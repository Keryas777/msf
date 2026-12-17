#!/usr/bin/env python3
"""Read uncertain OCR words on the original crop with two local PSMs."""
import argparse
import concurrent.futures
import io
import json
import math
from pathlib import Path
import subprocess
import time

import numpy as np
from PIL import Image


def targets(reads):
    anchor = next((read for read in reads if read.get("psm") == 11 and read.get("text")), None)
    if not anchor:
        return []
    other = {w["text"] for r in reads if r is not anchor for w in r.get("wordBoxes", [])}
    cursor, regions = 0, []
    for word in anchor["wordBoxes"]:
        value, box = word.get("text"), word.get("bbox")
        if not value or not box:
            continue
        start = anchor["text"].find(value, cursor)
        if start < 0:
            continue
        cursor = start+len(value)
        conf = word.get("confidence")
        if (conf is None or conf < 80 or value not in other) and len(value) <= 32:
            regions.append((conf if conf is not None else -1, start, cursor, box, anchor["text"]))
    return sorted(regions,key=lambda item: item[0])[:3]


def process(item, reads):
    image = Image.fromarray(np.asarray(item["rgba"],dtype=np.uint8).reshape(item["height"],item["width"],4)[...,:3])
    output = []
    calls = 0
    for confidence, start, end, box, original in targets(reads):
        rect = (max(0, math.floor(box["x0"]/2)-2), max(0, math.floor(box["y0"]/2)-3),
                min(image.width, math.ceil(box["x1"]/2)+2), min(image.height, math.ceil(box["y1"]/2)+3))
        if rect[2] <= rect[0] or rect[3] <= rect[1]:
            continue
        crop = image.crop(rect)
        buf = io.BytesIO()
        crop.resize((crop.width*3,crop.height*3),Image.Resampling.BICUBIC).save(buf,format="PNG")
        for psm in (8,13):
            result = subprocess.run(["tesseract","stdin","stdout","--psm",str(psm),"-l","eng"],
                input=buf.getvalue(),capture_output=True,check=True,timeout=12)
            calls += 1
            text = " ".join(result.stdout.decode("utf-8").split())
            if not text or len(text) > 40 or text == original[start:end]:
                continue
            output.append(dict(rank=item["rank"],protocol="expanded-history",variant="baseline_rgb_focused",
                psm=psm,text=original[:start]+text+original[end:],alternativeFragment=text,
                sourceRect=list(rect),source="focused-word-ocr",parent=original,
                start=start,end=end,initialConfidence=confidence))
    return calls,output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("reads","crops","output"):
        parser.add_argument("--"+key,required=True)
    args = parser.parse_args()
    read = lambda path: json.loads(Path(path).read_text(encoding="utf-8"))
    reads={r["rank"]:r["reads"] for r in read(args.reads)}
    crops=read(args.crops)
    started=time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        outputs=list(executor.map(lambda c: process(c,reads[c["rank"]]),crops))
    report=dict(kind="private-identity-focused-ocr-v1",calls=sum(c for c,_ in outputs),
        seconds=time.perf_counter()-started,rows=[r for _,rows in outputs for r in rows])
    Path(args.output).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
