#!/usr/bin/env python3
"""Compare local OCR models and RGB preparation on private historical crops."""
import argparse, base64, concurrent.futures, gzip, hashlib, io, json, os, subprocess, tempfile
from pathlib import Path
from PIL import Image

def distance(a,b):
    row=list(range(len(b)+1))
    for i,c in enumerate(a,1):
        nxt=[i]
        for j,d in enumerate(b):nxt.append(min(nxt[-1]+1,row[j+1]+1,row[j]+(c!=d)))
        row=nxt
    return row[-1]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("manifest","images","fast","shared","v5","v7","output"):
        p.add_argument("--"+k,type=Path,required=True)
    p.add_argument("--sample",type=int,default=40,help="First N development fields, for resource sampling")
    a=p.parse_args()
    if a.output.exists():raise ValueError("Output already exists")
    models={k:gzip.decompress(getattr(a,k).read_bytes()) if getattr(a,k).suffix==".gz"
            else getattr(a,k).read_bytes() for k in ("fast","shared")}
    if not 1<=a.sample<=40:raise ValueError("Sample must be 1–40")
    manifest=json.loads(a.manifest.read_text());jobs=[];labels={};native={};tasks=[]
    with tempfile.TemporaryDirectory(prefix="identity-model-") as directory:
        tmp=Path(directory)
        for k,b in models.items():
            (tmp/(k+".gz")).write_bytes(gzip.compress(b,mtime=0))
            (tmp/k).mkdir();(tmp/k/"eng.traineddata").write_bytes(b)
        for cap in manifest["captures"]:
            source=a.images/cap["file"]
            if hashlib.sha256(source.read_bytes()).hexdigest()!=cap["sha256"]:raise ValueError("Source SHA mismatch")
            with Image.open(source) as im:
                for r in cap["rows"]:
                    if len(jobs)>=a.sample:break
                    rank=r["rank"];x,y,xx,yy=r["rect"];labels[rank]=r["visualLabel"]
                    job={"rank":rank}
                    for variant,top,bottom in (("primary",8,8),("asymmetric",4,12)):
                        crop=im.convert("RGB").crop((x,max(0,y-top),min(im.width,xx+80),min(im.height,yy+bottom)))
                        scaled=crop.resize((crop.width*2,crop.height*2),Image.Resampling.BICUBIC)
                        b=io.BytesIO();crop.save(b,format="PNG")
                        job[variant]={"png":base64.b64encode(b.getvalue()).decode(),
                          "sha256":hashlib.sha256(scaled.convert("RGBA").tobytes()).hexdigest()}
                        f=tmp/f"{rank}-{variant}.png";scaled.save(f)
                        for model in models:
                            tasks.append((rank,model,variant,f,tmp))
                    jobs.append(job)
        if len(jobs)!=a.sample:raise ValueError("Insufficient fields")
        def read_native(task):
            rank,model,variant,f,tmp=task
            psm=11 if variant=="primary" else 7
            cmd=["tesseract",str(f),"stdout","-l","eng","--tessdata-dir",str(tmp/model),
              "--oem","1","--psm",str(psm),"--dpi","300","-c","preserve_interword_spaces=1"]
            text=subprocess.check_output(cmd,stderr=subprocess.DEVNULL,timeout=30,
              env={**os.environ,"OMP_THREAD_LIMIT":"1"}).decode()
            return rank,model+"-"+variant," ".join(text.split())
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            for rank,key,text in pool.map(read_native,tasks):native.setdefault(str(rank),{})[key]=text
        print("Native comparison complete",flush=True)
        (tmp/"jobs.json").write_text(json.dumps(jobs))
        subprocess.run(["node",str(Path(__file__).with_suffix(".cjs")),str(tmp),str(a.v5.resolve()),str(a.v7.resolve())],check=True)
        browser=json.loads((tmp/"result.json").read_text())
    summary={}
    def metrics(pairs):
        return dict(errors=sum(distance(s,labels[int(i)]) for i,s in pairs),
          exact=sum(s==labels[int(i)] for i,s in pairs),
          cer=sum(distance(s,labels[int(i)]) for i,s in pairs)/sum(len(labels[int(i)]) for i,s in pairs))
    summary["native"]={k:metrics([(i,v[k]) for i,v in native.items()]) for k in next(iter(native.values()))}
    for b in browser:
        stats={}
        for key in b["rows"][0]["reads"]:
            pairs=[(r["rank"],r["reads"][key]) for r in b["rows"] if key in r["reads"]]
            stats[key]=metrics(pairs)
        coverage={}
        for config in b["configs"]:
            key=config["id"]
            candidates={r["rank"]:r["candidates"][key] for r in b["rows"]}
            coverage[key]={"covered":sum(labels[i] in c for i,c in candidates.items()),
              "vsHistorical":None}
        summary[b["name"]]={"metrics":stats,"coverage":coverage,"configs":b["configs"],
          "pixelChecks":b["pixelChecks"],"cache":b["cache"],"memory":b["memory"],"version":b["version"]}
    report={"scope":"Historical fixed crops, provisional labels, no calibration; detailed outputs private",
      "models":{k:{"bytes":len(v),"sha256":hashlib.sha256(v).hexdigest(),
      "gzipBytes":len(gzip.compress(v,mtime=0))} for k,v in models.items()},
      "summary":summary,"native":native,"browsers":browser}
    with a.output.open("x") as f:json.dump(report,f,ensure_ascii=False);f.write("\n")
    print(json.dumps(summary,ensure_ascii=False))
if __name__=="__main__":main()
