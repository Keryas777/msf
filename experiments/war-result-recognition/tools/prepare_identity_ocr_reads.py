#!/usr/bin/env python3
"""Private reference OCR campaign: Tesseract CLI, eng, PSM 11 and 7."""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from PIL import Image

def prepare(manifest, directory, temporary):
    rows = []
    ranks = set()
    for capture in manifest["captures"]:
        path = directory / capture["file"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != capture["sha256"]:
            raise ValueError("Source hash mismatch")
        with Image.open(path) as source:
            if source.size != (capture["width"], capture["height"]):
                raise ValueError("Source dimensions mismatch")
            image = source.convert("RGB")
            for row in capture["rows"]:
                rank = row["rank"]
                if rank in ranks:
                    raise ValueError("Duplicate rank")
                ranks.add(rank)
                x0,y0,x1,y1 = row["rect"]
                if not (0 <= x0 < x1 <= image.width and 0 <= y0 < y1 <= image.height):
                    raise ValueError("Invalid crop")
                crop = image.crop(row["rect"])
                target = temporary / f"{rank}.png"
                crop.resize((crop.width*2,crop.height*2),Image.Resampling.BICUBIC).save(target)
                rows.append(dict(rank=rank,label=row["visualLabel"],split=capture["split"],crop=target))
    return rows

def recognize(row):
    reads=[]
    for psm in (11,7):
        start=time.monotonic()
        result=subprocess.run(["tesseract",str(row["crop"]),"stdout","-l","eng","--psm",str(psm),"tsv"],
                              capture_output=True,text=True,check=True,env={**os.environ,"OMP_THREAD_LIMIT":"1"})
        words=[]; confidences=[]
        for line in result.stdout.splitlines()[1:]:
            cols=line.split("\t",11)
            if len(cols)==12 and cols[11].strip() and float(cols[10])>=0:
                words.append(cols[11])
                confidences.append(float(cols[10]))
        reads.append(dict(psm=psm,text=" ".join(words),
                          confidence=sum(confidences)/len(confidences) if confidences else None,
                          durationMs=round((time.monotonic()-start)*1000)))
    return {k:v for k,v in row.items() if k!="crop"} | {"reads":reads}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("screenshots",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--workers",type=int,default=4,choices=range(1,9))
    args=parser.parse_args()
    manifest=json.loads(args.manifest.read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory(prefix="identity-ocr-") as directory:
        rows=prepare(manifest,args.screenshots,Path(directory))
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
            report=list(executor.map(recognize,rows))
    with args.output.open("x",encoding="utf-8") as file:
        json.dump(report,file,ensure_ascii=False,indent=2)

if __name__=="__main__":
    main()
