"""Create privacy derivatives from reviewed face rectangles; never infer boxes.

Run with a private manifest and output directory. Originals are read-only.
Face coordinates are normalized, top-left, on already-oriented source images.
Lossless WebP preserves decoded source pixels outside the redaction rectangles.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageChops, ImageDraw, ImageFilter


def checked_boxes(row):
    if row.get('reviewed') is not True or not isinstance(row.get('faces'), list):
        raise ValueError('Every image requires explicit visual review: ' + row['id'])
    for box in row['faces']:
        values = [box.get(k) for k in ('x', 'y', 'width', 'height')]
        if not all(type(v) in (int, float) and math.isfinite(v) for v in values):
            raise ValueError('Invalid face coordinates')
        x, y, w, h = values
        if not (0 <= x < 1 and 0 <= y < 1 and w > 0 and h > 0 and x+w <= 1.00001 and y+h <= 1.00001):
            raise ValueError('Face box outside image')
    return row['faces']


def redact(image, boxes):
    image = image.convert('RGB')
    output = image.copy()
    coverage = Image.new('L', image.size, 0)
    draw = ImageDraw.Draw(coverage)
    for box in boxes:
        x, y, w, h = [box[k] for k in ('x', 'y', 'width', 'height')]
        # Margin covers ears, profile edges, and detection-box imprecision.
        margin = box.get('margin', 0.20)
        if not isinstance(margin, (int, float)) or not 0 <= margin <= 0.5:
            raise ValueError('Invalid face margin')
        left = max(0, math.floor((x-w*margin)*image.width))
        top = max(0, math.floor((y-h*margin)*image.height))
        right = min(image.width, math.ceil((x+w*(1+margin))*image.width))
        bottom = min(image.height, math.ceil((y+h*(1+margin))*image.height))
        bounds = (left, top, right, bottom)
        tile = image.crop(bounds)
        blurred = tile.filter(ImageFilter.GaussianBlur(max(12, min(tile.size)*0.25)))
        mask = Image.new('L', tile.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, tile.width-1, tile.height-1), radius=min(tile.size)*0.12, fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(min(tile.size)*0.035))
        output.paste(blurred, (left, top), mask)
        draw.rectangle((left, top, right-1, bottom-1), fill=255)
    outside = ImageChops.difference(image, output)
    outside.paste((0, 0, 0), (0, 0), coverage)
    if outside.getbbox() is not None:
        raise ValueError('Pixels changed outside redaction regions')
    return output, coverage


def process(manifest, destination):
    rows = json.loads(Path(manifest).read_text())['photos']
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=True)
    results = []
    ids = set()
    names = set()
    for row in rows:
        if row['id'] in ids:
            raise ValueError('Duplicate photo ID')
        ids.add(row['id'])
        for item in row['variants']:
            if item['outputName'] in names:
                raise ValueError('Duplicate output filename')
            names.add(item['outputName'])
    def process_row(row):
        boxes = checked_boxes(row)
        variants = []
        for item in row['variants']:
            source = Path(item['path'])
            if hashlib.sha256(source.read_bytes()).hexdigest() != item['sha256']:
                raise ValueError('Source changed after review: ' + str(source))
            filename = item['outputName']
            if Path(filename).name != filename or not filename.endswith('.webp'):
                raise ValueError('Invalid output filename')
            target = destination / filename
            with Image.open(source) as raw:
                original = raw.convert('RGB')
                output, coverage = redact(original, boxes)
                output.save(target, format='WEBP', lossless=True, method=4, exif=b'')
                with Image.open(target) as check:
                    if ImageChops.difference(output, check.convert('RGB')).getbbox() is not None:
                        raise ValueError('Output is not pixel-exact lossless')
                    if check.getexif():
                        raise ValueError('Output contains EXIF')
            variants.append({'path': str(target), 'sha256': hashlib.sha256(target.read_bytes()).hexdigest(), 'bytes': target.stat().st_size, 'source': str(source), 'unchangedOutsideFaces': True})
        return {'id': row['id'], 'faceRegions': len(boxes), 'variants': variants}
    with ThreadPoolExecutor(max_workers=3) as workers:
        results = list(workers.map(process_row, rows))
    (destination / 'verification.json').write_text(json.dumps(results, indent=2)+'\n')
    print(json.dumps({'photos': len(results), 'faceRegions': sum(r['faceRegions'] for r in results), 'variants': sum(len(r['variants']) for r in results)}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    process(args.manifest, args.destination)
