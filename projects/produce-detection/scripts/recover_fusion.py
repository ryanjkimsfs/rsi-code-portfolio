#!/usr/bin/env python3
"""Recover fusion-ablation predictions (semantic-only / objectness-only) from a
stored __toolrank run, with no API re-calls.

For each detection we recover:
  tool_score = cached OWLv2 region objectness (matched by IoU>=0.95)
  lvlm_conf  = fused**2 / tool_score        (geomean inverse)
and emit:
  <model>__abl_toolonly_text.json  (confidence = tool_score)
  <model>__abl_lvlmonly_text.json  (confidence = lvlm_conf)
"""
import argparse, json, os, glob

CACHE = "results/cache/som/v2/predictions-owlv2"
PRED = "results/predictions"


def iou(a, b):
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    ua = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / ua if ua > 0 else 0.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True, help="base __toolrank model name")
    a = ap.parse_args()
    base = json.load(open(f"{PRED}/{a.model}__toolrank.json"))
    preds = base["predictions"]
    lvlm_out, tool_out = {}, {}
    matched = total = 0
    for img, dets in preds.items():
        lo, to = [], []
        cf = f"{CACHE}/{img}.regions.json"
        cache = json.load(open(cf)) if os.path.exists(cf) else {"regions": [], "scores": []}
        regions, scores = cache["regions"], cache["scores"]
        for d in dets:
            total += 1
            bb = d["bbox"]
            best, bi = 0.0, -1
            for i, r in enumerate(regions):
                j = iou(bb, r)
                if j > best:
                    best, bi = j, i
            if bi >= 0 and best >= 0.95:
                matched += 1
                ts = float(scores[bi])
            else:
                ts = None
            fused = float(d["confidence"])
            if ts and ts > 0:
                lv = min(1.0, (fused * fused) / ts)
            else:
                lv, ts = fused, fused  # fallback: no cache match
            lo.append({**d, "confidence": round(lv, 4)})
            to.append({**d, "confidence": round(ts, 4)})
        lvlm_out[img] = lo
        tool_out[img] = to
    for tag, out in (("lvlmonly", lvlm_out), ("toolonly", tool_out)):
        name = f"{a.model}__abl_{tag}_text"
        json.dump({"model": name, "family": "lvlm", "predictions": out},
                  open(f"{PRED}/{name}.json", "w"), ensure_ascii=False)
        print(f"wrote {PRED}/{name}.json")
    print(f"box match {matched}/{total}")


if __name__ == "__main__":
    main()
