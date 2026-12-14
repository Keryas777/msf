#!/usr/bin/env python3
"""Prepare private V5 identity crops and word-box OCR inputs from the ranking manifest."""
import argparse
import concurrent.futures
import hashlib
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


def crop_bounds(rect, row_index, image_size, crop_protocol):
    x0, y0, x1, y1 = rect
    width, height = image_size
    if crop_protocol == "manifest":
        bounds = (x0, y0, x1, y1)
    elif crop_protocol == "v5-fixed":
        y0 = CROP_FIRST_ROW_Y + row_index * CROP_ROW_STEP
        bounds = (x0, y0, x1 + CROP_RIGHT_EXTENSION, y0 + CROP_HEIGHT)
    elif crop_protocol == "history-horizontal":
        bounds = (x0, y0, x1 + CROP_RIGHT_EXTENSION, y1)
    elif crop_protocol == "history-vertical":
        bounds = (x0, max(0, y0 - 8), x1, min(height, y1 + 8))
    elif crop_protocol == "expanded-history":
        bounds = (x0, max(0, y0 - 8),
                  min(width, x1 + CROP_RIGHT_EXTENSION),
                  min(height, y1 + 8))
    else:
        raise ValueError(f"Unknown crop protocol: {crop_protocol}")
    if not (0 <= bounds[0] < bounds[2] <= width and
            0 <= bounds[1] < bounds[3] <= height):
        raise ValueError(f"Invalid {crop_protocol} crop: {bounds}")
    if crop_protocol == "v5-fixed" and (bounds[2] - bounds[0], bounds[3] - bounds[1]) != (510, CROP_HEIGHT):
        raise ValueError(f"Unexpected V5 fixed crop size: {bounds}")
    return bounds


def parse_tsv_word_rows(tsv):
    """Parse Tesseract TSV without CSV quote rules; the text column is raw TSV text."""
    words = []
    for line in tsv.splitlines()[1:]:
        columns = line.split("\t", 11)
        if len(columns) != 12 or columns[0] != "5" or not columns[11].strip():
            continue
        confidence = float(columns[10])
        if confidence < 0:
            continue
        left, top, width, height = map(int, columns[6:10])
        text = columns[11].strip()
        words.append({"text": text, "confidence": confidence,
                      "bbox": {"x0": left, "y0": top,
                               "x1": left + width, "y1": top + height}})
    return words


def prepare(manifest, screenshots, temporary, crop_protocol="manifest"):
    if crop_protocol not in {"manifest", "v5-fixed", "history-horizontal",
                             "history-vertical", "expanded-history"}:
        raise ValueError(f"Unknown crop protocol: {crop_protocol}")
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
                bounds = crop_bounds(row["rect"], row_index, image.size, crop_protocol)
                crop = image.crop(bounds)
                rgba = list(crop.tobytes())
                crops.append({"rank": rank, "width": crop.width, "height": crop.height,
                              "rgba": rgba, "cropRect": list(bounds),
                              "cropProtocol": crop_protocol})
                scaled_path = temporary / f"{rank}.png"
                crop.convert("RGB").resize(
                    (crop.width * OCR_SCALE, crop.height * OCR_SCALE),
                    Image.Resampling.BICUBIC
                ).save(scaled_path)
                tasks.append({"rank": rank, "split": capture["split"],
                              "label": row["visualLabel"], "crop": scaled_path,
                              "cropRect": list(bounds), "cropProtocol": crop_protocol})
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
        word_boxes = parse_tsv_word_rows(result.stdout)
        words = [item["text"] for item in word_boxes]
        confidences = [item["confidence"] for item in word_boxes]
        reads.append({"psm": psm, "text": " ".join(words),
                      "confidence": sum(confidences) / len(confidences) if confidences else None,
                      "wordBoxes": word_boxes})
    return {"rank": task["rank"], "split": task["split"], "label": task["label"],
            "cropRect": task["cropRect"], "cropProtocol": task["cropProtocol"], "reads": reads}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("screenshots", type=Path)
    parser.add_argument("crops_output", type=Path)
    parser.add_argument("ocr_output", type=Path)
    parser.add_argument("--crop-protocol", choices=("manifest", "v5-fixed", "history-horizontal",
                                                    "history-vertical", "expanded-history"),
                        default="manifest")
    parser.add_argument("--workers", type=int, default=4, choices=range(1, 9))
    args = parser.parse_args()
    if args.crops_output.exists() or args.ocr_output.exists():
        raise FileExistsError("Refusing to overwrite an existing V5 input")
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    version = subprocess.run(["tesseract", "--version"], capture_output=True,
                             text=True, check=True).stdout.splitlines()[0]
    with tempfile.TemporaryDirectory(prefix="identity-local-v5-") as temporary_name:
        crops, tasks = prepare(manifest, args.screenshots, Path(temporary_name), args.crop_protocol)
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
            annotations = list(executor.map(recognize, tasks))
    for row in annotations:
        row["tesseractVersion"] = version
    args.crops_output.write_text(json.dumps(crops, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    args.ocr_output.write_text(json.dumps(annotations, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Prepared {len(crops)} {args.crop_protocol} crops and {len(annotations) * 2} OCR reads with {version}")


if __name__ == "__main__":
    main()
