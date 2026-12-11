"""방법 3 — DetToolChain-style visual scaffolding (arXiv:2403.12488).

DetToolChain overlays measurement aids (rulers / grids) on the image and pairs
them with a detection chain-of-thought so the MLLM reads coordinates off the
overlaid scale instead of guessing them. This is a faithful but simplified core:
we overlay a labeled coordinate ruler on the query image and use a CoT prompt
(configs/prompts/dettoolchain_detection.txt). Not implemented from the full
paper: the multi-step toolchain (zoom-in crops, scene-graph priors, iterative
box-refinement diagnosis).

Rendering notes — each of these fixes a failure documented in
ANALYSIS_som_dtc_failure.md:

* The ruler is labeled in the MODEL's own coordinate scale (0-1000 for the
  Gemini/Gemma `coord_norm: thousand` convention, else original pixels), so the
  numbers the model reads match the convention `parsing._to_pixels` decodes.
* **The scale is part of the cache key.** It used not to be, so one cached grid
  was shared across models with different `coord_norm`: pixel-convention models
  were handed a 0-1000 ruler and answered in 0-1000, which the parser then read
  as pixels — producing boxes up to 5.5x the image size.
* Labels live in a white margin OUTSIDE the picture, never on top of it. The
  test images are small (275x183 .. 599x385) and GT boxes are ~3% of image area,
  so labels drawn over the content used to sit directly on the objects.
* The picture is upscaled so the ruler is legible: the old renderer used PIL's
  ~6x11px default bitmap font, which on a 275px-wide image made 4-digit labels
  unreadable and overlapping at the right edge.
* Gridlines are alpha-blended, not opaque, so they mark position without
  erasing the thin produce stems they cross.

Numbers the model reads off the ruler are in the ORIGINAL image frame, so the
upscale and the margins are invisible to the parser — it still receives values
that map straight back onto ground-truth pixels.
"""

from __future__ import annotations

from pathlib import Path

from ...config import resolve_path

# Bumped whenever rendering changes, so stale cached grids are never reused.
RENDER_VERSION = "v2"

# Upscale small images until the long side reaches this, so the ruler is legible
# relative to the picture content.
TARGET_LONG_SIDE = 1024

_FONT_CANDIDATES = (
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
)


def _load_font(size: int):
    from PIL import ImageFont
    for path in _FONT_CANDIDATES:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def overlay_grid(image_path: str, coord_norm: str, out_path: Path,
                 divisions: int = 10) -> None:
    """Render the image with a labeled coordinate ruler around it.

    Layout: the (upscaled) picture sits inside a white frame; tick labels go in
    the top and left margins; gridlines are alpha-blended across the picture.
    Labels use `coord_norm`'s scale measured on the ORIGINAL image size.
    """
    from PIL import Image, ImageDraw

    im = Image.open(image_path).convert("RGB")
    orig_w, orig_h = im.size

    # --- upscale so the ruler is readable ---------------------------------
    scale = max(1.0, TARGET_LONG_SIDE / max(orig_w, orig_h))
    pic_w, pic_h = round(orig_w * scale), round(orig_h * scale)
    pic = im.resize((pic_w, pic_h), Image.LANCZOS)

    font_size = max(14, round(min(pic_w, pic_h) * 0.035))
    font = _load_font(font_size)
    margin = round(font_size * 2.4)          # room for labels + ticks
    pad = round(font_size * 0.6)             # breathing room right/bottom

    canvas = Image.new("RGB", (margin + pic_w + pad, margin + pic_h + pad),
                       (255, 255, 255))
    canvas.paste(pic, (margin, margin))

    # --- gridlines, alpha-blended over the picture only -------------------
    line_w = max(1, round(font_size * 0.08))
    lines = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lines)
    for i in range(divisions + 1):
        x = margin + round(i * pic_w / divisions)
        y = margin + round(i * pic_h / divisions)
        ld.line([(x, margin), (x, margin + pic_h)], fill=(0, 255, 255, 110),
                width=line_w)
        ld.line([(margin, y), (margin + pic_w, y)], fill=(0, 255, 255, 110),
                width=line_w)
    canvas = Image.alpha_composite(canvas.convert("RGBA"), lines).convert("RGB")

    # --- ticks + labels in the margins (never over the picture) -----------
    draw = ImageDraw.Draw(canvas)
    ink = (0, 0, 0)
    tick = round(font_size * 0.35)
    # Label in the model's own scale, measured on the ORIGINAL image.
    full_x = 1000.0 if coord_norm == "thousand" else float(orig_w)
    full_y = 1000.0 if coord_norm == "thousand" else float(orig_h)

    for i in range(divisions + 1):
        x = margin + round(i * pic_w / divisions)
        y = margin + round(i * pic_h / divisions)
        draw.line([(x, margin - tick), (x, margin)], fill=ink, width=line_w)
        draw.line([(margin - tick, y), (margin, y)], fill=ink, width=line_w)

        xlab = str(round(i * full_x / divisions))
        ylab = str(round(i * full_y / divisions))
        _, _, lw, lh = draw.textbbox((0, 0), xlab, font=font)
        # centre on the tick, then clamp so the end labels stay on canvas
        tx = min(max(0, x - lw // 2), canvas.width - lw - 1)
        draw.text((tx, max(0, margin - tick - lh - 3)), xlab, fill=ink, font=font)

        _, _, lw, lh = draw.textbbox((0, 0), ylab, font=font)
        ty = min(max(0, y - lh // 2), canvas.height - lh - 1)
        draw.text((max(0, margin - tick - lw - 3), ty), ylab, fill=ink, font=font)

    # Frame the picture so the ruler's origin is unambiguous.
    draw.rectangle([margin, margin, margin + pic_w, margin + pic_h],
                   outline=ink, width=line_w)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


# ---------------------------------------------------------------------------
# Debugging prompts — DetToolChain's self-verification step
# ---------------------------------------------------------------------------

_BOX_COLOURS = [(255, 0, 0), (0, 200, 255), (255, 220, 0), (0, 255, 100),
                (255, 0, 220), (255, 140, 0), (140, 100, 255)]


def overlay_predictions(image_path: str, coord_norm: str, out_path: Path,
                        detections, crop: tuple | None = None,
                        divisions: int = 10) -> None:
    """Ruler view with the model's OWN boxes drawn on it, each numbered.

    This is DetToolChain's debugging prompt: rather than trusting a single
    forward pass, the predicted boxes are rendered back onto the image and the
    model is asked to inspect its own work — tighten a loose box, delete one
    that is on a basket, add an instance it walked past. Seeing the boxes is the
    point; describing them in text does not give the model the same signal.

    `detections` are in the frame of the (cropped) picture, in original pixels.
    """
    from PIL import Image, ImageDraw

    im = Image.open(image_path).convert("RGB")
    if crop is not None:
        im = im.crop(crop)
    w, h = im.size

    scale = max(1.0, TARGET_LONG_SIDE / max(w, h))
    pic = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    draw = ImageDraw.Draw(pic)
    font_size = max(14, round(min(pic.size) * 0.035))
    font = _load_font(font_size)
    line_w = max(2, round(font_size * 0.12))

    for i, d in enumerate(detections, 1):
        colour = _BOX_COLOURS[(i - 1) % len(_BOX_COLOURS)]
        x1, y1, x2, y2 = (v * scale for v in d.bbox)
        draw.rectangle([x1, y1, x2, y2], outline=colour, width=line_w)
        tag = str(i)
        _, _, tw, th = draw.textbbox((0, 0), tag, font=font)
        pad = max(2, font_size // 6)
        tx = min(max(0, x1), pic.width - tw - 2 * pad)
        ty = min(max(0, y1), pic.height - th - 2 * pad)
        draw.rectangle([tx, ty, tx + tw + 2 * pad, ty + th + 2 * pad], fill=colour)
        draw.text((tx + pad, ty + pad), tag, fill=(0, 0, 0), font=font)

    # Re-apply the ruler around the annotated picture so round two still reads
    # coordinates off a scale rather than guessing them.
    tmp = out_path.with_suffix(".raw.jpg")
    tmp.parent.mkdir(parents=True, exist_ok=True)
    pic.resize((w, h), Image.LANCZOS).save(tmp)
    overlay_grid(str(tmp), coord_norm, out_path, divisions=divisions)
    tmp.unlink(missing_ok=True)


def debug_view(image_path: str, coord_norm: str, detections, round_no: int,
               crop: tuple | None = None, tag: str = "full") -> str:
    """Path to a debugging view for one (image, view, round). Not cached —
    it depends on that run's predictions, which change every time."""
    out = (resolve_path("results/cache/dtc") / RENDER_VERSION
           / f"{coord_norm}-debug" / f"{Path(image_path).stem}__{tag}_r{round_no}.jpg")
    overlay_predictions(image_path, coord_norm, out, detections, crop=crop)
    return str(out)


def gridded_query(image_path: str, coord_norm: str) -> str:
    """Path to a ruler-annotated copy of the query image (cached).

    The cache directory is keyed by render version AND coordinate scale: models
    with a different `coord_norm` need a differently-labeled ruler and must
    never share a file.
    """
    out = (resolve_path("results/cache/dtc") / RENDER_VERSION / coord_norm
           / Path(image_path).name)
    if not out.exists():
        overlay_grid(image_path, coord_norm, out)
    return str(out)


# ---------------------------------------------------------------------------
# Regional divide — DetToolChain's zoom-in tool
# ---------------------------------------------------------------------------

def overlay_grid_crop(image_path: str, coord_norm: str, out_path: Path,
                      crop: tuple, divisions: int = 5) -> None:
    """Ruler-annotate one CROP, labeled in the CROP's own coordinate frame.

    Labeling tiles in the *full* image's frame was tried first and does not
    work: Gemini-family models ignore the printed ruler and answer in their
    native 0-1000 normalization of whatever image they were handed. On a
    left-half tile that produced boxes reaching x=585px inside a tile that ends
    at x=343px. So we label each tile in its own frame — which is what the model
    is going to report anyway — and `tiled_queries` hands back the offset so the
    caller can map the parsed boxes into global pixels itself.
    """
    from PIL import Image, ImageDraw

    im = Image.open(image_path).convert("RGB")
    full_w, full_h = im.size
    x0, y0, x1, y1 = crop
    tile = im.crop((x0, y0, x1, y1))
    tw, th = tile.size

    scale = max(1.0, TARGET_LONG_SIDE / max(tw, th))
    pic_w, pic_h = round(tw * scale), round(th * scale)
    pic = tile.resize((pic_w, pic_h), Image.LANCZOS)

    font_size = max(14, round(min(pic_w, pic_h) * 0.035))
    font = _load_font(font_size)
    margin = round(font_size * 2.4)
    pad = round(font_size * 0.6)

    canvas = Image.new("RGB", (margin + pic_w + pad, margin + pic_h + pad),
                       (255, 255, 255))
    canvas.paste(pic, (margin, margin))

    line_w = max(1, round(font_size * 0.08))
    lines = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lines)
    for i in range(divisions + 1):
        x = margin + round(i * pic_w / divisions)
        y = margin + round(i * pic_h / divisions)
        ld.line([(x, margin), (x, margin + pic_h)], fill=(0, 255, 255, 110),
                width=line_w)
        ld.line([(margin, y), (margin + pic_w, y)], fill=(0, 255, 255, 110),
                width=line_w)
    canvas = Image.alpha_composite(canvas.convert("RGBA"), lines).convert("RGB")

    draw = ImageDraw.Draw(canvas)
    ink = (0, 0, 0)
    tick = round(font_size * 0.35)
    # Tile-local scale: this tile's own left/top edge is the origin.
    full_x = 1000.0 if coord_norm == "thousand" else float(tw)
    full_y = 1000.0 if coord_norm == "thousand" else float(th)

    for i in range(divisions + 1):
        x = margin + round(i * pic_w / divisions)
        y = margin + round(i * pic_h / divisions)
        draw.line([(x, margin - tick), (x, margin)], fill=ink, width=line_w)
        draw.line([(margin - tick, y), (margin, y)], fill=ink, width=line_w)

        xlab = str(round(i * full_x / divisions))
        ylab = str(round(i * full_y / divisions))
        _, _, lw, lh = draw.textbbox((0, 0), xlab, font=font)
        tx = min(max(0, x - lw // 2), canvas.width - lw - 1)
        draw.text((tx, max(0, margin - tick - lh - 3)), xlab, fill=ink, font=font)

        _, _, lw, lh = draw.textbbox((0, 0), ylab, font=font)
        ty = min(max(0, y - lh // 2), canvas.height - lh - 1)
        draw.text((max(0, margin - tick - lw - 3), ty), ylab, fill=ink, font=font)

    draw.rectangle([margin, margin, margin + pic_w, margin + pic_h],
                   outline=ink, width=line_w)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


def tiled_queries(image_path: str, coord_norm: str, tiles: int = 2,
                  overlap: float = 0.15) -> list:
    """`tiles`x`tiles` overlapping ruler-annotated crops, cached on disk.

    Returns `[(path, (x0, y0, x1, y1)), ...]` — the crop box lets the caller
    parse each tile in the tile's own frame and then shift the boxes into the
    full image. DetToolChain's regional-divide tool.

    It exists because the ruler alone trades recall for precision: on this
    dataset it raised per-prediction IoU from 0.127 to 0.285 while dropping the
    model from 4.1 to 2.7 boxes per image, against a ground truth of 9.9.
    Zooming in gives each small, densely-packed instance enough pixels to be
    worth reporting.

    Tiles overlap so an object on a seam is whole in at least one of them; the
    caller de-duplicates the union with NMS.
    """
    from PIL import Image

    with Image.open(image_path) as im:
        w, h = im.size
    step_x, step_y = w / tiles, h / tiles
    pad_x, pad_y = step_x * overlap, step_y * overlap

    stem = Path(image_path).stem
    base = (resolve_path("results/cache/dtc") / RENDER_VERSION
            / f"{coord_norm}-tiles{tiles}")
    out = []
    for r in range(tiles):
        for c in range(tiles):
            crop = (max(0, int(c * step_x - pad_x)),
                    max(0, int(r * step_y - pad_y)),
                    min(w, int((c + 1) * step_x + pad_x)),
                    min(h, int((r + 1) * step_y + pad_y)))
            path = base / f"{stem}__r{r}c{c}.jpg"
            if not path.exists():
                overlay_grid_crop(image_path, coord_norm, path, crop)
            out.append((str(path), crop))
    return out
