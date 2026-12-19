#!/usr/bin/env python3
"""Control only fields where archived asymmetric PSM 7 differs from the candidate."""
import argparse, base64, hashlib, io, json, subprocess, tempfile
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
    for n in ("preview","manifest","images","live","ocr","output"):p.add_argument("--"+n,type=Path,required=True)
    a=p.parse_args()
    raw=Path(str(a.output)+"-raw.json");summary=Path(str(a.output)+"-summary.json")
    if raw.exists() or summary.exists():raise ValueError("Output already exists")
    live=json.loads(a.live.read_text())
    ocr=json.loads(a.ocr.read_text())["browsers"]
    previous={b["name"]:{r["rank"]:r for r in b["rows"]} for b in ocr}
    different={r["rank"] for b in live for r in b["rows"] if
        r["baseline"]!=previous[b["name"]][r["rank"]]["reads"]["v5-fast-explicit-asymmetric"]}
    jobs=[];labels={}
    for cap in json.loads(a.manifest.read_text())["captures"]:
        source=a.images/cap["file"]
        if hashlib.sha256(source.read_bytes()).hexdigest()!=cap["sha256"]:raise ValueError("Source hash mismatch")
        with Image.open(source) as image:
            for r in cap["rows"]:
                rank=r["rank"];labels[rank]=r["visualLabel"]
                if rank not in different:continue
                x,y,xx,yy=r["rect"];job={"rank":rank}
                for key,top,bottom in (("primary",8,8),("asymmetric",4,12)):
                    crop=image.convert("RGB").crop((x,max(0,y-top),min(image.width,xx+80),min(image.height,yy+bottom)))
                    buf=io.BytesIO();crop.save(buf,format="PNG")
                    job[key]=base64.b64encode(buf.getvalue()).decode()
                jobs.append(job)
    with tempfile.TemporaryDirectory(prefix="identity-arbitration-") as tmp:
        f=Path(tmp)/"jobs.json";f.write_text(json.dumps(jobs))
        subprocess.run(["node",str(Path(__file__).with_suffix(".cjs")),str(a.preview.resolve()),
            str(f),str(raw.resolve())],check=True)
    controls=json.loads(raw.read_text());report={"scope":"Targeted differing fields only; no parameter changes",
        "fields":len(different),"browsers":{}}
    for b in controls:
        name=b["name"];baseline={r["rank"]:r for r in next(v for v in live if v["name"]==name)["rows"]}
        counts={k:{"errors":0,"exact":0} for k in ("candidate","primary","same7","asymmetric7")}
        reasons={}
        for r in b["rows"]:
            rank=r["rank"];expected=labels[rank]
            for k in counts:
                value=r["chosen"] if k=="candidate" else r[k]["text"]
                counts[k]["errors"]+=distance(value,expected);counts[k]["exact"]+=value==expected
            old=baseline[rank]["baseline"]
            if old!=r["chosen"]:reason="replay-disagreement"
            elif not r["triggered"]:reason="psm7-not-triggered"
            elif r["conflict"] and not r["chosen"]:reason="conflict-abstention"
            elif r["chosen"]==r["primary"]["text"]:reason="primary-retained"
            else:reason="fallback-selected"
            reasons[reason]=reasons.get(reason,0)+1
        report["browsers"][name]={"metricsOnDifferingFields":counts,"reasons":reasons,
            "cropChanges":sum(r["same7"]["text"]!=r["asymmetric7"]["text"] for r in b["rows"]),
            "asymmetricReplayMatches":sum(r["asymmetric7"]["text"]==previous[name][r["rank"]]["reads"]["v5-fast-explicit-asymmetric"] for r in b["rows"]),
            "rawPsm7InCandidates":sum(r["asymmetric7"]["text"] in baseline[r["rank"]]["modes"]["single"]["combined"] for r in b["rows"])}
    with summary.open("x") as f:json.dump(report,f,indent=2);f.write("\n")
    print(json.dumps(report))
if __name__=="__main__":main()
