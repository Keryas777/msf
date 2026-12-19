#!/usr/bin/env python3
"""Offline ablation of crop margins using per-row manifest rectangles.

The manifest and captures are supplied separately and are not included here.
Generated output contains provisional names and must be kept private.
"""
import argparse
import concurrent.futures
import hashlib
import json
import os
import subprocess
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy.ndimage import gaussian_filter

DEFAULT_WINDOWS = [
    {"id": "manifest", "left": 0, "right": 0, "top": 0, "bottom": 0},
    {"id": "right40_y8", "left": 0, "right": 40, "top": 8, "bottom": 8},
    {"id": "right80_y8", "left": 0, "right": 80, "top": 8, "bottom": 8},
    {"id": "right120_y8", "left": 0, "right": 120, "top": 8, "bottom": 8},
    {"id": "right160_y8", "left": 0, "right": 160, "top": 8, "bottom": 8},
    {"id": "right40_y0", "left": 0, "right": 40, "top": 0, "bottom": 0},
    {"id": "right80_y0", "left": 0, "right": 80, "top": 0, "bottom": 0},
    {"id": "right120_y0", "left": 0, "right": 120, "top": 0, "bottom": 0},
    {"id": "right80_y4", "left": 0, "right": 80, "top": 4, "bottom": 4},
    {"id": "right80_y12", "left": 0, "right": 80, "top": 12, "bottom": 12},
    {"id": "right80_y16", "left": 0, "right": 80, "top": 16, "bottom": 16},
    {"id": "right80_top4_bottom12", "left": 0, "right": 80, "top": 4, "bottom": 12},
    {"id": "right80_top12_bottom4", "left": 0, "right": 80, "top": 12, "bottom": 4},
    {"id": "left16_right80_y8", "left": 16, "right": 80, "top": 8, "bottom": 8},
]


def distance(a, b):
    a, b = list(a), list(b)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(cur[-1] + 1, prev[j] + 1,
                           prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def crop_rect(row, image, window):
    x0, y0, x1, y1 = row["rect"]
    return [max(0, x0 - window["left"]), max(0, y0 - window["top"]),
            min(image.width, x1 + window["right"]), min(image.height, y1 + window["bottom"])]


def edge_diagnostics(crop, margins):
    gray = np.asarray(crop.convert("L"), dtype=np.float32)
    ink = np.abs(gray - gaussian_filter(gray, sigma=(3.0, 14.0), mode="nearest")) > 8.0
    h, w = ink.shape
    border = max(1, min(2, h // 4, w // 4))
    left = min(margins["left"], w)
    right = min(margins["right"], w)
    top = min(margins["top"], h)
    bottom = min(margins["bottom"], h)
    return {
        "foregroundPixels": int(ink.sum()),
        "edgeInkAbsoluteContrastPixels": {
            "left": int(ink[:, :border].sum()), "right": int(ink[:, -border:].sum()),
            "top": int(ink[:border, :].sum()), "bottom": int(ink[-border:, :].sum())},
        "addedMarginInkPixels": {
            "left": int(ink[:, :left].sum()) if left else 0,
            "right": int(ink[:, w-right:].sum()) if right else 0,
            "top": int(ink[:top, :].sum()) if top else 0,
            "bottom": int(ink[h-bottom:, :].sum()) if bottom else 0}
    }


def read_ocr(image, psm):
    from tempfile import NamedTemporaryFile
    with NamedTemporaryFile(suffix=".png") as f:
        image.save(f.name)
        start = time.perf_counter()
        proc = subprocess.run(["tesseract", f.name, "stdout", "-l", "eng", "--psm", str(psm), "tsv"],
                              capture_output=True, text=True, check=True,
                              env={**os.environ, "OMP_THREAD_LIMIT": "1"})
        elapsed = (time.perf_counter() - start) * 1000
    words, boxes, confidences = [], [], []
    for line in proc.stdout.splitlines()[1:]:
        cols = line.split("\t", 11)
        if len(cols) != 12 or not cols[11].strip():
            continue
        try:
            conf = float(cols[10])
        except ValueError:
            continue
        if conf < 0:
            continue
        words.append(cols[11]); confidences.append(conf)
        boxes.append({"text": cols[11], "confidence": conf, "left": int(cols[6]), "top": int(cols[7]),
                      "width": int(cols[8]), "height": int(cols[9])})
    return {"text": " ".join(words), "confidence": float(np.mean(confidences)) if confidences else None,
            "boxes": boxes, "durationMs": round(elapsed, 2)}


def run(args):
    manifest_bytes = args.manifest.read_bytes()
    manifest = json.loads(manifest_bytes)
    windows = json.loads(args.windows_json.read_text(encoding="utf-8")) if args.windows_json else DEFAULT_WINDOWS
    ids = [w.get("id") for w in windows]
    if len(set(ids)) != len(ids) or any(not isinstance(i, str) or not i for i in ids):
        raise ValueError("Every window must have a unique non-empty id")
    for window in windows:
        if any(not isinstance(window.get(key), int) or window[key] < 0 for key in ("left", "right", "top", "bottom")):
            raise ValueError(f"Margins must be non-negative integers: {window}")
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
                for window in windows:
                    rect = crop_rect(row, source, window)
                    crop = source.crop(tuple(rect))
                    for psm in (11, 7):
                        tasks.append({"rank": row["rank"], "label": row["visualLabel"], "split": capture["split"],
                                      "window": window, "rect": rect, "originalRect": row["rect"],
                                      "psm": psm,
                                      "image": crop.resize((crop.width * 2, crop.height * 2), Image.Resampling.BICUBIC)})

    def execute(task):
        read = read_ocr(task["image"], task["psm"])
        diagnostics = edge_diagnostics(task["image"].resize((task["image"].width // 2, task["image"].height // 2),
                                                            Image.Resampling.BICUBIC),
                                       task["window"])
        return {k: v for k, v in task.items() if k not in ("image", "label")} | {
            "label": task["label"], "windowId": task["window"]["id"],
            "margin": {k: task["window"][k] for k in ("left", "right", "top", "bottom")},
            "read": read, "edgeDiagnostics": diagnostics}

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(execute, tasks))
    summaries = {}
    for window in windows:
        for psm in (11, 7):
            for split in ("development", "reserved-for-later-validation", "all"):
                selected = [r for r in rows if r["windowId"] == window["id"] and r["psm"] == psm and
                            (split == "all" or r["split"] == split)]
                if not selected:
                    continue
                chars = sum(len(r["label"]) for r in selected)
                errors = sum(distance(r["label"], r["read"]["text"]) for r in selected)
                summaries[f"{window['id']}/PSM{psm}/{split}"] = {
                    "names": len(selected), "errors": errors, "referenceScalars": chars,
                    "cer": errors / chars, "exact": sum(r["label"] == r["read"]["text"] for r in selected),
                    "medianMs": float(np.median([r["read"]["durationMs"] for r in selected])),
                    "p95Ms": float(np.percentile([r["read"]["durationMs"] for r in selected], 95)),
                    "rowsWithInkAtCropBorder": sum(any(r["edgeDiagnostics"]["edgeInkAbsoluteContrastPixels"][side] for side in ("left", "right", "top", "bottom")) for r in selected),
                    "meanAddedMarginInk": {side: float(np.mean([r["edgeDiagnostics"]["addedMarginInkPixels"][side] for r in selected])) for side in ("left", "right", "top", "bottom")}}
    report = {"kind": "private-identity-crop-window-sweep", "labelsUnicodeVerified": False,
              "manifestSHA256": hashlib.sha256(manifest_bytes).hexdigest(), "windowDefinitions": windows,
              "tesseractVersion": subprocess.run(["tesseract", "--version"], capture_output=True,
                                                   text=True, check=True).stdout.splitlines()[0],
              "protocols": ["per-row manifest base plus explicit margins"],
              "rows": rows, "summary": summaries,
              "limitations": ["All 40 visual transcripts remain provisional and 12 were inspected previously.",
                              "Edge ink is a contrast proxy, not a semantic detector of neighboring UI.",
                              "This fixed-window sweep does not qualify an adaptive crop selector."]}
    args.output.write_text(json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"windows": len(windows), "reads": len(rows), "summary": summaries}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--screenshots", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--windows-json", type=Path, help="Optional private JSON array of {id,left,right,top,bottom}")
    parser.add_argument("--workers", type=int, default=4, choices=range(1, 9))
    run(parser.parse_args())


if __name__ == "__main__":
    main()
