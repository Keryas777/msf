#!/usr/bin/env python3
"""Offline OCR image-preparation ablation.

Input manifests, screenshots, labels, and generated reports are supplied
separately and should remain outside the repository. Labels are only used
after OCR to score output; image settings do not depend on a label.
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
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
from scipy.ndimage import gaussian_filter


def edit_distance(a, b):
    a, b = list(a), list(b)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(cur[-1] + 1, prev[j] + 1,
                           prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def otsu_threshold(gray):
    hist = np.bincount(np.asarray(gray, dtype=np.uint8).ravel(), minlength=256)
    total = int(hist.sum())
    weighted = int(np.dot(np.arange(256), hist))
    left_n = left_sum = 0
    best, threshold = -1.0, 0
    for i, count in enumerate(hist):
        left_n += int(count)
        left_sum += i * int(count)
        right_n = total - left_n
        if not left_n or not right_n:
            continue
        delta = left_sum / left_n - (weighted - left_sum) / right_n
        between = left_n * right_n * delta * delta
        if between > best:
            best, threshold = between, i
    return threshold


def variants(crop):
    gray = crop.convert("L")
    rgb2 = crop.resize((crop.width * 2, crop.height * 2), Image.Resampling.BICUBIC)
    g2 = gray.resize((gray.width * 2, gray.height * 2), Image.Resampling.BICUBIC)
    result = {
        "baseline_rgb_2x_bicubic": rgb2,
        "gray_2x_bicubic": g2,
        "green_2x_bicubic": crop.getchannel("G").resize((crop.width * 2, crop.height * 2), Image.Resampling.BICUBIC),
        "gray_autocontrast_1pct": ImageOps.autocontrast(g2, cutoff=1),
        "gray_equalize": ImageOps.equalize(g2),
        "gray_unsharp": g2.filter(ImageFilter.UnsharpMask(radius=1, percent=120, threshold=2)),
        "gray_2x_lanczos": gray.resize((gray.width * 2, gray.height * 2), Image.Resampling.LANCZOS),
        "gray_3x_bicubic": gray.resize((gray.width * 3, gray.height * 3), Image.Resampling.BICUBIC),
    }
    threshold = otsu_threshold(gray)
    src = np.asarray(gray, dtype=np.float32)
    background = gaussian_filter(src, sigma=(3.0, 14.0), mode="nearest")
    result["otsu_dark_on_white"] = gray.point(lambda v: 255 if v <= threshold else 0).resize(
        (gray.width * 2, gray.height * 2), Image.Resampling.NEAREST)
    result["otsu_bright_on_black"] = gray.point(lambda v: 255 if v > threshold else 0).resize(
        (gray.width * 2, gray.height * 2), Image.Resampling.NEAREST)
    bright_diff = src - background
    dark_diff = -bright_diff
    for level in (4, 6, 8, 12, 16, 24):
        local_mask = np.where(bright_diff > level, 255, 0).astype(np.uint8)
        local_image = Image.fromarray(local_mask, mode="L")
        result[f"local_bright_mask_t{level}"] = local_image.resize(
            (gray.width * 2, gray.height * 2), Image.Resampling.NEAREST)
    for sigma_y, sigma_x in ((2.0, 10.0), (5.0, 20.0)):
        bg = gaussian_filter(src, sigma=(sigma_y, sigma_x), mode="nearest")
        local_mask = np.where(src - bg > 8.0, 255, 0).astype(np.uint8)
        result[f"local_bright_mask_s{int(sigma_y)}x{int(sigma_x)}"] = Image.fromarray(
            local_mask, mode="L").resize((gray.width * 2, gray.height * 2), Image.Resampling.NEAREST)
    t8 = Image.fromarray(np.where(bright_diff > 8.0, 255, 0).astype(np.uint8), mode="L")
    result["local_bright_mask"] = t8.resize((gray.width * 2, gray.height * 2), Image.Resampling.NEAREST)
    result["local_bright_mask_bicubic"] = t8.resize(
        (gray.width * 2, gray.height * 2), Image.Resampling.BICUBIC)
    for polarity, diff in (("bright", bright_diff), ("dark", dark_diff)):
        soft = np.clip(128.0 + 4.0 * diff, 0.0, 255.0).astype(np.uint8)
        result[f"local_{polarity}_soft_x4"] = Image.fromarray(soft, mode="L").resize(
            (gray.width * 2, gray.height * 2), Image.Resampling.BICUBIC)
    return result


def read_tesseract(image, psm):
    import io
    from tempfile import NamedTemporaryFile
    with NamedTemporaryFile(suffix=".png") as f:
        image.save(f.name)
        start = time.perf_counter()
        proc = subprocess.run(
            ["tesseract", f.name, "stdout", "-l", "eng", "--psm", str(psm), "tsv"],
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
        words.append(cols[11])
        confidences.append(conf)
        boxes.append({"left": int(cols[6]), "top": int(cols[7]),
                      "width": int(cols[8]), "height": int(cols[9]),
                      "text": cols[11], "confidence": conf})
    return {"text": " ".join(words),
            "confidence": sum(confidences) / len(confidences) if confidences else None,
            "boxes": boxes, "durationMs": round(elapsed, 2)}


def crop_for_protocol(image, row, protocol):
    x0, y0, x1, y1 = row["rect"]
    if protocol == "manifest":
        rect = (x0, y0, x1, y1)
    elif protocol == "expanded-history":
        rect = (x0, max(0, y0 - 8), min(image.width, x1 + 80), min(image.height, y1 + 8))
    else:
        raise ValueError(f"Unknown crop protocol: {protocol}")
    return image.crop(rect), list(rect)


def run(args):
    manifest_path = Path(args.manifest)
    manifest_bytes = manifest_path.read_bytes()
    manifest = json.loads(manifest_bytes)
    tasks = []
    for capture in manifest["captures"]:
        path = Path(args.screenshots) / capture["file"]
        raw = path.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        if digest != capture["sha256"]:
            raise ValueError(f"Screenshot SHA-256 mismatch: {path.name}")
        with Image.open(path) as src:
            if src.size != (capture["width"], capture["height"]):
                raise ValueError(f"Screenshot dimensions mismatch: {path.name}")
            screenshot = src.convert("RGB")
        for row in capture["rows"]:
            for protocol in args.protocol:
                crop, rect = crop_for_protocol(screenshot, row, protocol)
                for variant_name, image in variants(crop).items():
                    for psm in (11, 7):
                        tasks.append((row["rank"], row["visualLabel"], capture["split"],
                                      protocol, rect, variant_name, psm, image.copy()))

    def execute(task):
        rank, label, split, protocol, rect, variant_name, psm, image = task
        read = read_tesseract(image, psm)
        return {"rank": rank, "label": label, "split": split,
                "protocol": protocol, "cropRect": rect, "variant": variant_name,
                "psm": psm, **read}

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(execute, tasks))
    labels = {row["rank"]: row["label"] for row in rows}
    splits = {row["rank"]: row["split"] for row in rows}
    summaries = {}
    for protocol in args.protocol:
        for variant_name in variants(Image.new("RGB", (8, 8))).keys():
            for psm in (11, 7):
                selected = [r for r in rows if r["protocol"] == protocol and
                            r["variant"] == variant_name and r["psm"] == psm]
                if len(selected) != 40:
                    raise ValueError(f"Expected 40 reads; got {len(selected)} for {protocol}/{variant_name}/PSM{psm}")
                errors = sum(edit_distance(r["label"], r["text"]) for r in selected)
                exact = sum(r["label"] == r["text"] for r in selected)
                summaries[f"{protocol}/{variant_name}/PSM{psm}"] = {
                    "errors": errors, "referenceScalars": sum(len(labels[r["rank"]]) for r in selected),
                    "cer": errors / sum(len(labels[r["rank"]]) for r in selected),
                    "exact": exact,
                    "medianMs": float(np.median([r["durationMs"] for r in selected])),
                    "p95Ms": float(np.percentile([r["durationMs"] for r in selected], 95)),
                }
    report = {"kind": "private-ocr-image-preparation-ablation",
              "labelsUnicodeVerified": False,
              "sourceManifestSHA256": hashlib.sha256(manifest_bytes).hexdigest(),
              "tesseractVersion": subprocess.run(["tesseract", "--version"], capture_output=True,
                                                    text=True, check=True).stdout.splitlines()[0],
              "tesseractLanguage": "eng", "protocols": args.protocol,
              "variantNames": list(variants(Image.new("RGB", (8, 8))).keys()),
              "summary": summaries, "rows": rows}
    out = Path(args.output)
    out.write_text(json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"summary": summaries, "output": str(out), "reads": len(rows)}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--screenshots", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--protocol", choices=("manifest", "expanded-history"),
                        action="append", default=[])
    parser.add_argument("--workers", type=int, default=4, choices=range(1, 9))
    args = parser.parse_args()
    if not args.protocol:
        args.protocol = ["manifest"]
    run(args)


if __name__ == "__main__":
    main()
