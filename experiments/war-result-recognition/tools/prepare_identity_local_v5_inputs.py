#!/usr/bin/env python3
"""Prepare private V5 identity crops and word-box OCR inputs from the ranking manifest."""
import argparse
import concurrent.futures
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
from PIL import Image

CROP_RIGHT_EXTENSION = 80
CROP_FIRST_ROW_Y = 264
CROP_ROW_STEP = 96
CROP_HEIGHT = 50
OCR_SCALE = 2


def prepare(manifest, screenshots, temporary):
    crops = []
    tasks = []
    seen = set()
    for capture in manifest["captures"]:
        source_path = screenshots / capture["file"]
        source_bytes = source_path.read_bytes()
        if hashlib.sha256(source_bytes).hexdigest() != capture["sha256"]:
            raise ValueError(f"Source hash mismatch: {capture['file']}")
        with Image.open(source_path) as source:
            if source.size != (capture["width"], capture["height"]):
                raise ValueError(f"Source dimensions mismatch: {capture['file']}")
            image = source.convert("RGBA")
            for row_index, row in enumerate(capture["rows"]):
                rank = row["rank"]
                if rank in seen:
                    raise ValueError(f"Duplicate rank: {rank}")
                seen.add(rank)
                x0, _, x1, _ = row["rect"]
                y0 = CROP_FIRST_ROW_Y + row_index * CROP_ROW_STEP
                bounds = (x0, y0, x1 + CROP_RIGHT_EXTENSION, y0 + CROP_HEIGHT)
                if not (0 <= bounds[0] < bounds[2] <= image.width and
                        0 <= bounds[1] < bounds[3] <= image.height):
                    raise ValueError(f"Invalid V5 crop for rank {rank}: {bounds}")
                crop = image.crop(bounds)
                if crop.size != (510, CROP_HEIGHT):
                    raise ValueError(f"Unexpected V5 crop size for rank {rank}: {crop.size}")
                rgba = list(crop.tobytes())
                crops.append({"rank": rank, "width": crop.width, "height": crop.height, "rgba": rgba})
                scaled_path = temporary / f"{rank}.png"
                crop.convert("RGB").resize(
                    (crop.width * OCR_SCALE, crop.height * OCR_SCALE),
                    Image.Resampling.BICUBIC
                ).save(scaled_path)
                tasks.append({"rank": rank, "split": capture["split"],
                              "label": row["visualLabel"], "crop": scaled_path})
    if len(crops) != 40 or len(seen) != 40:
        raise ValueError(f"Expected 40 unique ranking rows, found {len(seen)}")
    return crops, tasks


def recognize(task):
    reads = []
    for psm in (11, 7):
        result = subprocess.run(
            ["tesseract", str(task["crop"]), "stdout", "-l", "eng",
             "--psm", str(psm), "tsv"],
            capture_output=True, text=True, check=True,
            env={**os.environ, "OMP_THREAD_LIMIT": "1"}
        )
        words = []
        confidences = []
        word_boxes = []
        for item in csv.DictReader(io.StringIO(result.stdout), delimiter="\t"):
            if item.get("level") != "5" or not item.get("text", "").strip():
                continue
            confidence = float(item["conf"])
            if confidence < 0:
                continue
            text = item["text"].strip()
            left, top = int(item["left"]), int(item["top"])
            width, height = int(item["width"]), int(item["height"])
            words.append(text)
            confidences.append(confidence)
            word_boxes.append({"text": text, "confidence": confidence,
                               "bbox": {"x0": left, "y0": top,
                                        "x1": left + width, "y1": top + height}})
        reads.append({"psm": psm, "text": " ".join(words),
                      "confidence": sum(confidences) / len(confidences) if confidences else None,
                      "wordBoxes": word_boxes})
    return {"rank": task["rank"], "split": task["split"], "label": task["label"], "reads": reads}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("screenshots", type=Path)
    parser.add_argument("crops_output", type=Path)
    parser.add_argument("ocr_output", type=Path)
    parser.add_argument("--workers", type=int, default=4, choices=range(1, 9))
    args = parser.parse_args()
    if args.crops_output.exists() or args.ocr_output.exists():
        raise FileExistsError("Refusing to overwrite an existing V5 input")
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    version = subprocess.run(["tesseract", "--version"], capture_output=True,
                             text=True, check=True).stdout.splitlines()[0]
    with tempfile.TemporaryDirectory(prefix="identity-local-v5-") as temporary_name:
        crops, tasks = prepare(manifest, args.screenshots, Path(temporary_name))
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
            annotations = list(executor.map(recognize, tasks))
    args.crops_output.write_text(json.dumps(crops, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    args.ocr_output.write_text(json.dumps(annotations, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Prepared {len(crops)} crops and {len(annotations) * 2} OCR reads with {version}")


if __name__ == "__main__":
    main()
