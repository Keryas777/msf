#!/usr/bin/env python3
"""Compare bounded font policies on the same archived development candidates."""
import argparse,hashlib,json,subprocess,tempfile,time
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
    for k in ("manifest","images","native","outline","historical","output"):
        p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args()
    if a.output.exists():raise ValueError("Output already exists")
    manifest=json.loads(a.manifest.read_text())
    refs={r["rank"]:r for r in json.loads(a.historical.read_text())["details"]}
    jobs=[]
    for cap in manifest["captures"]:
        path=a.images/cap["file"]
        if hashlib.sha256(path.read_bytes()).hexdigest()!=cap["sha256"]:raise ValueError("SHA mismatch")
        with Image.open(path) as im:
            for r in cap["rows"]:
                x,y,xx,yy=r["rect"];crop=im.convert("RGBA").crop((x,max(0,y-8),min(im.width,xx+80),min(im.height,yy+8)))
                jobs.append(dict(rank=r["rank"],width=crop.width,height=crop.height,data=list(crop.tobytes()),
                                 texts=[s["text"] for s in refs[r["rank"]]["scores"]]))
    if len(jobs)!=40:raise ValueError("Expected 40 fields")
    with tempfile.TemporaryDirectory(prefix="identity-multifont-") as directory:
        tmp=Path(directory);(tmp/"jobs.json").write_text(json.dumps(jobs,separators=(",",":")))
        t=time.monotonic()
        subprocess.run(["node",str(Path(__file__).with_name("identity-multifont-runner.cjs")),
          str(tmp/"jobs.json"),str(a.native.resolve()),str(a.outline.resolve()),str(tmp/"scores.json")],check=True)
        result=json.loads((tmp/"scores.json").read_text())
    summary={}
    for method in ("single","native","complementary","progressive"):
        errors=exact=top5=covered=lost=gained=0;ms=0;calls=0;missing=0
        for row in result["rows"]:
            expected=refs[row["rank"]]["expected"];m=row["methods"][method];ranked=m["ranked"]
            top=ranked[0]["text"] if ranked else "";base=row["methods"]["single"]["ranked"]
            base=base[0]["text"] if base else ""
            errors+=distance(top,expected);exact+=top==expected
            top5+=expected in [v["text"] for v in ranked[:5]]
            covered+=expected in [v["text"] for v in ranked]
            lost+=base==expected and top!=expected;gained+=base!=expected and top==expected
            ms+=m["milliseconds"];calls+=sum(m["diagnostics"].get("fontCalls",[]))
            missing+=bool(ranked and ranked[0]["missing"])
        summary[method]=dict(errors=errors,cer=errors/sum(len(r["expected"]) for r in refs.values()),
          exact=exact,top5=top5,covered=covered,exactLostVsSingle=lost,exactGainedVsSingle=gained,
          topWithMissingGlyphs=missing,milliseconds=ms,fontComparisons=calls)
    report=dict(summary=summary,elapsedSeconds=time.monotonic()-t,peakRssKiB=result["peakRssKiB"],
                scope="Archived candidate strings and expanded crops, provisional labels. Outline compatibility only.",rows=result["rows"])
    with a.output.open("x",encoding="utf-8") as f:json.dump(report,f,ensure_ascii=False);f.write("\n")
    print(json.dumps(summary))

if __name__=="__main__":main()
