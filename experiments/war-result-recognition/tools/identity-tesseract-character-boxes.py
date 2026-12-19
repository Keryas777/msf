#!/usr/bin/env python3
"""Offline Tesseract makebox export for targeted character matching.

Generated box reports contain recognition text; keep the output private."""
import argparse
import concurrent.futures
import hashlib
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
from PIL import Image


def crop_rect(row, image, protocol):
    x0, y0, x1, y1 = row["rect"]
    if protocol == "manifest":
        return (x0, y0, x1, y1)
    if protocol == "expanded-history":
        return (x0, max(0, y0 - 8), min(image.width, x1 + 80), min(image.height, y1 + 8))
    raise ValueError(protocol)


def parse_boxes(text, height, scale=2):
    boxes = []
    for line in text.splitlines():
        parts = line.split()
        if len(parts) != 6:
            continue
        symbol = parts[0]
        try:
            left, bottom, right, top, page = map(int, parts[1:])
        except ValueError:
            continue
        boxes.append({"text": symbol, "page": page,
                      "bbox": {"x0": left / scale, "y0": (height - top) / scale,
                               "x1": right / scale, "y1": (height - bottom) / scale},
                      "rawBox": [left, bottom, right, top]})
    return boxes


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--manifest", required=True, type=Path)
    ap.add_argument("--screenshots", required=True, type=Path)
    ap.add_argument("--protocol", choices=("manifest", "expanded-history"), action="append", default=[])
    ap.add_argument("--output", required=True, type=Path)
    ap.add_argument("--workers", type=int, default=4, choices=range(1, 9))
    args = ap.parse_args()
    if not args.protocol:
        args.protocol = ["manifest"]
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    tasks = []
    for capture in manifest["captures"]:
        source_path = args.screenshots / capture["file"]
        if hashlib.sha256(source_path.read_bytes()).hexdigest() != capture["sha256"]:
            raise ValueError(f"Source SHA-256 mismatch: {capture['file']}")
        with Image.open(source_path) as source:
            if source.size != (capture["width"], capture["height"]):
                raise ValueError(f"Wrong screenshot dimensions: {capture['file']}")
            source = source.convert("RGB")
            for row in capture["rows"]:
                for protocol in args.protocol:
                    rect = crop_rect(row, source, protocol)
                    crop = source.crop(rect)
                    scaled = crop.resize((crop.width * 2, crop.height * 2), Image.Resampling.BICUBIC)
                    tasks.append({"rank": row["rank"], "label": row["visualLabel"],
                                  "split": capture["split"], "protocol": protocol,
                                  "cropRect": list(rect), "width": crop.width, "height": crop.height,
                                  "image": scaled.copy()})

    def recognize(task):
        results = []
        with tempfile.NamedTemporaryFile(suffix=".png") as f:
            task["image"].save(f.name)
            for psm in (11, 7):
                start = time.perf_counter()
                p = subprocess.run(["tesseract", f.name, "stdout", "-l", "eng",
                                    "--psm", str(psm), "makebox"], capture_output=True,
                                   text=True, check=True,
                                   env={**os.environ, "OMP_THREAD_LIMIT": "1"})
                results.append({"psm": psm,
                                "boxes": parse_boxes(p.stdout, task["image"].height),
                                "durationMs": round((time.perf_counter() - start) * 1000, 2)})
        return {k: v for k, v in task.items() if k != "image"} | {"reads": results}

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(recognize, tasks))
    output = {"kind": "private-tesseract-character-boxes", "scale": 2,
              "tesseractVersion": subprocess.run(["tesseract", "--version"], capture_output=True,
                                                   text=True, check=True).stdout.splitlines()[0],
              "protocols": args.protocol, "rows": rows}
    args.output.write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"rows": len(rows), "characterBoxes": sum(len(r["boxes"]) for row in rows for r in row["reads"]),
                      "protocols": args.protocol, "output": str(args.output)}))


if __name__ == "__main__":
    main()
