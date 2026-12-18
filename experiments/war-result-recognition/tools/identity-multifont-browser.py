#!/usr/bin/env python3
"""Replay browser OCR hypotheses with single and progressive fonts on fixed crops."""
import argparse,base64,hashlib,io,json,subprocess,tempfile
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
    for k in ("manifest","images","ocr","native","outline","output"):
        p.add_argument("--"+k,type=Path,required=True)
    p.add_argument("--summarize-existing",action="store_true",help="Read existing private browser outputs only")
    a=p.parse_args()
    outputs=[Path(str(a.output)+s) for s in ("-chromium.json","-webkit.json","-summary.json")]
    if not a.summarize_existing and any(f.exists() for f in outputs):raise ValueError("Output already exists")
    if a.summarize_existing and not all(f.exists() for f in outputs[:2]):raise ValueError("Missing browser outputs")
    manifest=json.loads(a.manifest.read_text());ocr=json.loads(a.ocr.read_text())
    browsers={b["name"]:{r["rank"]:r for r in b["rows"]} for b in ocr["browsers"]}
    jobs=[];labels={}
    for cap in manifest["captures"]:
        source=a.images/cap["file"]
        if hashlib.sha256(source.read_bytes()).hexdigest()!=cap["sha256"]:raise ValueError("Hash mismatch")
        with Image.open(source) as im:
            for row in cap["rows"]:
                rank=row["rank"];x,y,xx,yy=row["rect"]
                crop=im.convert("RGB").crop((x,max(0,y-8),min(im.width,xx+80),min(im.height,yy+8)))
                buf=io.BytesIO();crop.save(buf,format="PNG")
                evidence={}
                for name,records in browsers.items():
                    r=records[rank];reads=[dict(text=r["jsCanvas11"],variant="baseline_rgb_primary"),
                      dict(text=r["jsCanvas7"],variant="baseline_rgb_psm7")]
                    if r["gray"] is not None:reads.append(dict(text=r["gray"],variant="gray_2x_bicubic"))
                    evidence[name]=dict(candidates=r["candidatesProgressive"][:16],reads=reads,baseline=r["jsCanvas11"])
                jobs.append(dict(rank=rank,png=base64.b64encode(buf.getvalue()).decode(),ocr=evidence))
                labels[rank]=row["visualLabel"]
    if len(jobs)!=40:raise ValueError("Expected 40 fields")
    if not a.summarize_existing:
        with tempfile.TemporaryDirectory(prefix="identity-multi-browser-") as tmp:
            j=Path(tmp)/"jobs.json";j.write_text(json.dumps(jobs))
            subprocess.run(["node",str(Path(__file__).with_suffix(".cjs")),str(j),str(a.native.resolve()),
              str(a.outline.resolve()),str(a.output.resolve())],check=True)
    summary={}
    for name,file in zip(("chromium","webkit"),outputs):
        data=json.loads(file.read_text());stats={}
        for method in ("single","progressive"):
            counts={k:0 for k in ("errors","exact","top5","covered","suggestionExact","correctChanges",
              "incorrectChanges","exactRegressions","abstentions","fontComparisons","milliseconds")}
            blockers={}
            visual_errors=visual_exact=ocr_errors=ocr_exact=0
            for row in data["rows"]:
                expected=labels[row["rank"]];m=row[method];ranking=m["fusion"]["combined"]
                top=ranking[0] if ranking else "";baseline=browsers[name][row["rank"]]["jsCanvas11"]
                suggestion=m["fusion"]["suggestions"]["combinedGate"] if not m["truncated"] else baseline
                counts["errors"]+=distance(top,expected);counts["exact"]+=top==expected
                counts["top5"]+=expected in ranking[:5];counts["covered"]+=expected in ranking
                counts["suggestionExact"]+=suggestion==expected
                counts["correctChanges"]+=suggestion!=baseline and suggestion==expected
                counts["incorrectChanges"]+=suggestion!=baseline and suggestion!=expected
                counts["exactRegressions"]+=baseline==expected and suggestion!=expected
                counts["abstentions"]+=suggestion==baseline
                counts["fontComparisons"]+=sum(m["diagnostics"].get("fontCalls",[]))
                counts["milliseconds"]+=m["ms"]
                visual=m["fusion"]["visual"];ocr_top=m["fusion"]["ocr"]
                v=visual[0] if visual else "";o=ocr_top[0] if ocr_top else ""
                visual_errors+=distance(v,expected);visual_exact+=v==expected
                ocr_errors+=distance(o,expected);ocr_exact+=o==expected
                by_text={r["text"]:r for r in m["ranked"]}
                candidate=ranking[0] if ranking else None
                reads=browsers[name][row["rank"]]
                support=sum(bool(t) and t==candidate for t in (reads["jsCanvas11"],reads["jsCanvas7"]))
                # Both RGB passes belong to one family.
                families=int(support>0)+int(bool(reads["gray"]) and reads["gray"]==candidate)
                reason=("truncated" if m["truncated"] else "no-candidate" if candidate is None else
                    "same-as-baseline" if candidate==baseline else
                    "baseline-missing" if baseline not in by_text else
                    "visual-margin" if by_text[candidate]["full"]<=by_text[baseline]["full"]+.05 else
                    "insufficient-ocr-families" if families<2 else "passed")
                blockers[reason]=blockers.get(reason,0)+1
            counts["cer"]=counts["errors"]/sum(map(len,labels.values()))
            counts.update(visualErrors=visual_errors,visualExact=visual_exact,ocrRankErrors=ocr_errors,
              ocrRankExact=ocr_exact,filterReasons=blockers);stats[method]=counts
        summary[name]=stats
    with outputs[2].open("w" if a.summarize_existing else "x") as f:json.dump(summary,f,indent=2);f.write("\n")
    print(json.dumps(summary))
if __name__=="__main__":main()
