#!/usr/bin/env python3
"""Convert private screenshot crops to a local JSON file for the JS mask benchmark.
Requires Pillow. Do not commit the input manifest, screenshots, or output crops.
"""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("screenshots", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    crops = []
    for capture in manifest["captures"]:
        path = args.screenshots / capture["file"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != capture["sha256"]:
            raise ValueError("Source hash mismatch: " + path.name)
        with Image.open(path) as source:
            if source.size != (capture["width"], capture["height"]):
                raise ValueError("Wrong screenshot size")
            image = source.convert("RGBA")
            for row in capture["rows"]:
                x0,y0,x1,y1 = row["rect"]
                if not (0 <= x0 < x1 <= image.width and 0 <= y0 < y1 <= image.height):
                    raise ValueError("Invalid crop")
                crop = image.crop((x0,y0,x1,y1))
                crops.append(dict(rank=row["rank"],width=crop.width,height=crop.height,rgba=list(crop.tobytes())))
    with args.output.open("x", encoding="utf-8") as f:
        json.dump(crops, f, separators=(",",":"))

if __name__ == "__main__":
    main()
