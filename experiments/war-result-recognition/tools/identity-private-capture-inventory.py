#!/usr/bin/env python3
"""Inventory private images without displaying names or pixels.

The output includes filenames and hashes and must remain outside the repository.
A perceptual match is a review flag, never proof of identity or independence.
"""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageOps

EXTENSIONS = {".png", ".jpeg", ".jpg", ".webp"}


def image_info(path):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    with Image.open(path) as image:
        width, height = image.size
        small = ImageOps.grayscale(image).resize((9, 8), Image.Resampling.LANCZOS)
        pixels = list(small.getdata())
    value = 0
    for y in range(8):
        for x in range(8):
            value = (value << 1) | (pixels[y*9+x] > pixels[y*9+x+1])
    return {"file": str(path), "sha256": digest, "width": width, "height": height,
            "differenceHash": f"{value:016x}", "bytes": path.stat().st_size}


def collect(roots):
    paths = sorted({p for root in roots for p in Path(root).rglob("*")
                    if p.is_file() and p.suffix.lower() in EXTENSIONS})
    return [image_info(path) for path in paths]


def distance(a, b):
    return (int(a, 16) ^ int(b, 16)).bit_count()


def inventory(candidates, used, manifest):
    expected = {r["captureId"]: r for r in manifest}
    result = []
    for item in candidates:
        exact = [u["file"] for u in used if u["sha256"] == item["sha256"]]
        near = [u["file"] for u in used if u["sha256"] != item["sha256"]
                and abs(u["width"]/u["height"] - item["width"]/item["height"]) < 0.03
                and distance(u["differenceHash"], item["differenceHash"]) <= 4]
        result.append({**item, "manifestHashMatch": item["sha256"] in expected,
                       "usedExact": exact, "usedPossibleReencode": near})
    return {"kind": "private-identity-capture-inventory-v1",
            "qualificationStatus": "unassigned pending session and identity verification",
            "manifestCount": len(manifest), "availableCount": len(result),
            "uniqueHashes": len({r["sha256"] for r in result}),
            "usedExactCount": sum(bool(r["usedExact"]) for r in result),
            "possibleReencodeCount": sum(bool(r["usedPossibleReencode"]) for r in result),
            "captures": result}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidates", action="append", required=True)
    parser.add_argument("--used", action="append", default=[])
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    report = inventory(collect(args.candidates), collect(args.used), manifest)
    Path(args.output).write_text(json.dumps(report, indent=2), encoding="utf-8")
