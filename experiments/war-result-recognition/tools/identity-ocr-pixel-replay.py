#!/usr/bin/env python3
"""Prepare private identical PNG inputs and evaluate controlled native/browser OCR."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
from PIL import Image


def distance(a, b):
    row = list(range(len(b)+1))
    for i, ca in enumerate(a, 1):
        next_row = [i]
        for j, cb in enumerate(b):
            next_row.append(min(next_row[-1]+1,row[j+1]+1,row[j]+(ca != cb)))
        row = next_row
    return row[-1]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ("manifest","images","model","historical","output"):
        p.add_argument("--"+key,type=Path,required=True)
    p.add_argument("--browser",choices=("both","chromium","webkit"),default="both")
    a=p.parse_args()
    manifest=json.loads(a.manifest.read_text())
    historical={r["rank"]:r for r in json.loads(a.historical.read_text())["details"]}
    if a.output.exists(): raise ValueError("Output already exists")
    labels={}
    with tempfile.TemporaryDirectory(prefix="identity-pixels-") as directory:
        tmp=Path(directory); jobs=[]
        for cap in manifest["captures"]:
            source=a.images/cap["file"]
            if hashlib.sha256(source.read_bytes()).hexdigest()!=cap["sha256"]: raise ValueError("Source hash mismatch")
            with Image.open(source) as im:
                if im.size!=(cap["width"],cap["height"]): raise ValueError("Dimensions mismatch")
                for row in cap["rows"]:
                    rank=row["rank"];x,y,xx,yy=row["rect"]
                    crop=im.convert("RGB").crop((x,max(0,y-8),min(im.width,xx+80),min(im.height,yy+8)))
                    crop.save(tmp/f"{rank}-source.png")
                    scaled=crop.resize((crop.width*2,crop.height*2),Image.Resampling.BICUBIC)
                    scaled.save(tmp/f"{rank}-canonical.png")
                    jobs.append(dict(rank=rank,rgbaSha256=hashlib.sha256(scaled.convert("RGBA").tobytes()).hexdigest()))
                    labels[rank]=row["visualLabel"]
        if len(jobs)!=40: raise ValueError("Expected 40 development fields")
        (tmp/"jobs.json").write_text(json.dumps(jobs))
        script=Path(__file__).with_name("identity-ocr-pixel-runner.cjs")
        subprocess.run(["node",str(script),str(tmp),str(a.model.resolve()),a.browser],check=True)
        result=json.loads((tmp/"result.json").read_text())
    summaries={}
    for browser in result["browsers"]:
        stats={}
        for method in ("nativeCanonical","nativeCanonical7","nativeInstalled","nativeInstalled7","jsCanonical11","jsCanonical7","nativeCanvas","nativeCanvas7","jsCanvas11","jsCanvas7","jsProgressive"):
            pairs=[(labels[r["rank"]],r[method]) for r in browser["rows"]]
            stats[method]={"errors":sum(distance(a,b) for a,b in pairs),"exact":sum(a==b for a,b in pairs)}
            stats[method]["cer"]=stats[method]["errors"]/sum(len(a) for a,b in pairs)
        browser["summary"]=stats
        browser["pixelChecks"]={"canonicalDecodedEqual":sum(r["canonicalHash"]==historical_hash for r,historical_hash in
            ((r,next(j["rgbaSha256"] for j in jobs if j["rank"]==r["rank"])) for r in browser["rows"])),
            "canvasEqualsCanonical":sum(r["canvasHash"]==r["canonicalHash"] for r in browser["rows"])}
        for left,right in (("nativeCanonical","nativeInstalled"),("nativeCanonical","jsCanonical11"),
                           ("nativeCanonical","nativeCanvas"),("nativeCanvas","jsCanvas11")):
            browser["summary"][left+" vs "+right]={"different":sum(r[left]!=r[right] for r in browser["rows"])}
        coverage={}
        for key in ("candidates11","candidates7","candidatesProgressive"):
            covered=sum(labels[r["rank"]] in r[key] for r in browser["rows"])
            missing=[dict(rank=r["rank"],historicalCovered=historical[r["rank"]]["covered"],
                reason="absent-from-reads-and-bounded-generation") for r in browser["rows"]
                if historical[r["rank"]]["covered"] and labels[r["rank"]] not in r[key]]
            coverage[key]={"covered":covered,"historicalCoveredMissing":missing,
                "newlyCovered":sum(not historical[r["rank"]]["covered"] and labels[r["rank"]] in r[key] for r in browser["rows"])}
        browser["coverage"]=coverage
        browser["grayCalls"]=sum(r["gray"] is not None for r in browser["rows"])
        summaries[browser["name"]]=browser["summary"]
    result["scope"]="40 development fields; PSM 11 primary, PSM 7 on same symmetric crop; OEM 1, DPI 300, spaces preserved. Provisional labels."
    with a.output.open("x",encoding="utf-8") as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write("\n")
    print(json.dumps(summaries))


if __name__=="__main__":main()
