#!/usr/bin/env python3
"""Run + score every ENABLED model in models.yaml, then build Table 1.

This is the one-command path to fill Table 1. For each enabled model it calls
`run_detection.py` then `evaluate.py`, and finally `make_table1.py`. A model
that fails (missing dependency, missing API key, unreachable local server) is
reported and skipped so the rest of the table still gets built.

    python scripts/run_all.py                 # all enabled models, class-aware
    python scripts/run_all.py --mode class_agnostic
    python scripts/run_all.py --only yolo26 rtdetr        # subset
    python scripts/run_all.py --skip-existing             # don't re-run models
                                                          #   that already have
                                                          #   predictions
    python scripts/run_all.py --limit 3                   # smoke test: 3 imgs

Table 1 (class-aware) is the paper number. To also get the "can it localize
without naming" view, run once more with --mode class_agnostic and compare.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.config import load_yaml, resolve_path  # noqa: E402

PY = sys.executable


def sh(cmd: list[str]) -> int:
    print("  $", " ".join(cmd))
    return subprocess.call(cmd, cwd=str(ROOT))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", default="configs/models.yaml")
    ap.add_argument("--dataset", default="configs/dataset.yaml")
    ap.add_argument("--mode", choices=["class_aware", "class_agnostic"],
                    default="class_aware", help="scoring mode (default class_aware)")
    ap.add_argument("--only", nargs="*", default=None,
                    help="run only these model names (default: all enabled)")
    ap.add_argument("--limit", type=int, default=0, help="run only N images each")
    ap.add_argument("--skip-existing", action="store_true",
                    help="skip inference if results/predictions/<model>.json exists")
    args = ap.parse_args()

    cfg = load_yaml(args.config)
    models = cfg["models"]
    if args.only:
        wanted = set(args.only)
        models = [m for m in models if m["name"] in wanted]
    else:
        models = [m for m in models if m.get("enabled", True)]

    if not models:
        raise SystemExit("no models selected (check --only or `enabled:` flags).")

    print(f"Selected {len(models)} model(s): {', '.join(m['name'] for m in models)}\n")

    ok, failed = [], []
    for m in models:
        name = m["name"]
        print(f"=== {name} ({m['family']}, shot={m.get('shot', 'zero')}) ===")
        pred_file = resolve_path(f"results/predictions/{name}.json")

        if args.skip_existing and pred_file.exists():
            print(f"  predictions exist, skipping inference: {pred_file}")
        else:
            run_cmd = [PY, "scripts/run_detection.py", "--model", name,
                       "--config", args.config, "--dataset", args.dataset]
            if args.limit:
                run_cmd += ["--limit", str(args.limit)]
            if sh(run_cmd) != 0:
                print(f"  !! inference failed for {name} — skipping\n")
                failed.append(name)
                continue

        eval_cmd = [PY, "scripts/evaluate.py", "--model", name,
                    "--dataset", args.dataset, "--mode", args.mode]
        if sh(eval_cmd) != 0:
            print(f"  !! scoring failed for {name} — skipping\n")
            failed.append(name)
            continue

        ok.append(name)
        print()

    print("Building Table 1 ...")
    sh([PY, "scripts/make_table1.py"])

    print("\n────────── summary ──────────")
    print(f"scored : {', '.join(ok) if ok else '(none)'}")
    if failed:
        print(f"failed : {', '.join(failed)}")
        print("  (missing dependency / API key / local server — see the error "
              "above each. This is expected for models you haven't set up yet.)")


if __name__ == "__main__":
    main()
