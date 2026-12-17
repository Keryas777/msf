#!/usr/bin/env python3
"""Compare existing, adaptive and manual crops on private development captures.

Manifest entries contain file, mode, side, baseline and manual rectangles
(x,y,width,height), and an optional provisional visual label. No files are uploaded.
"""
import argparse, concurrent.futures, hashlib, json, os, subprocess, tempfile
from pathlib import Path
from PIL import Image

def edits(a, b):
    table = [[(j, 0, j, 0) for j in range(len(b)+1)]]
    for i, ca in enumerate(a, 1):
        row = [(i, 0, 0, i)]
        for j, cb in enumerate(b, 1):
            def add(t, sub=0, ins=0, delete=0):
                return (t[0]+sub+ins+delete, t[1]+sub, t[2]+ins, t[3]+delete)
            row.append(min(add(table[-1][j-1], sub=int(ca!=cb)),
                           add(row[-1], ins=1), add(table[-1][j], delete=1)))
        table.append(row)
    n, sub, ins, delete = table[-1][-1]
    return dict(errors=n, substitutions=sub, insertions=ins, deletions=delete)

def read_crop(image, rect, psm):
    x,y,w,h = (rect[k] for k in ("x","y","width","height"))
    crop=image.crop((x,y,x+w,y+h)).resize((w*2,h*2), Image.Resampling.BICUBIC)
    with tempfile.NamedTemporaryFile(suffix=".png") as tmp:
        crop.save(tmp.name)
        p=subprocess.run(["tesseract",tmp.name,"stdout","-l","eng","--psm",str(psm)],
                         capture_output=True,text=True,check=True,env={**os.environ,"OMP_THREAD_LIMIT":"1"})
    return " ".join(p.stdout.split())

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("manifest","images","output"): p.add_argument("--"+name,type=Path,required=True)
    a=p.parse_args(); entries=json.loads(a.manifest.read_text()); jobs=[]
    helper=Path(__file__).with_name("identity-localization-geometry.cjs")
    for entry in entries:
        path=a.images/entry["file"]; raw=path.read_bytes()
        if entry.get("sha256") and hashlib.sha256(raw).hexdigest()!=entry["sha256"]: raise ValueError("SHA mismatch")
        with Image.open(path) as src: image=src.convert("RGBA")
        result=subprocess.run(["node",str(helper),str(image.width),str(image.height),entry["mode"],
                               entry.get("side",""),json.dumps(entry["baseline"])],
                              input=image.tobytes(),capture_output=True,check=True)
        geometry=json.loads(result.stdout)
        variants={"current":entry["baseline"],"adaptive":geometry["selected"],"manual":entry["manual"]}
        for name,box in variants.items():
            for psm in (11,7): jobs.append((entry,image,name,box,psm,geometry))
    def run(job):
        entry,image,name,box,psm,geometry=job
        text=read_crop(image,box,psm); label=entry.get("label")
        return dict(file=entry["file"],side=entry.get("side"),variant=name,rect=box,psm=psm,text=text,
                    label=label,metrics=edits(label,text) if label is not None else None,
                    geometry=geometry if name=="adaptive" else None)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool: rows=list(pool.map(run,jobs))
    summary={}
    for name in ("current","adaptive","manual"):
        for psm in (11,7):
            selected=[r for r in rows if r["variant"]==name and r["psm"]==psm and r["metrics"]]
            summary[f"{name}-psm{psm}"]={"names":len(selected),
                **{k:sum(r["metrics"][k] for r in selected) for k in ("errors","substitutions","insertions","deletions")},
                "exact":sum(r["text"]==r["label"] for r in selected)}
    report=dict(kind="private-development-localization-study",labelStatus="provisional visual transcription",
                engine="Tesseract CLI eng, 2x bicubic; not browser OCR",summary=summary,rows=rows)
    with a.output.open("x",encoding="utf-8") as f: json.dump(report,f,ensure_ascii=False,indent=2);f.write("\n")
    print(json.dumps(summary))
if __name__=="__main__": main()
