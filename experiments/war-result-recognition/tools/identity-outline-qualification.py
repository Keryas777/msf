#!/usr/bin/env python3
"""Compare outline references with same-name native atlas glyphs, privately."""
import argparse, importlib.util, json, statistics
from pathlib import Path
spec=importlib.util.spec_from_file_location("reference",Path(__file__).with_name("identity-visual-ranking-reference.py"))
ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ("native","outline","output"):p.add_argument("--"+key,type=Path,required=True)
    a=p.parse_args();native=json.loads(a.native.read_text());outlines=json.loads(a.outline.read_text())
    n={r["text"] for p in native for r in p["references"]}
    o={r["text"] for p in outlines for r in p["references"]};rows=[]
    for p in outlines:
        font={r["text"]:r for r in p["references"]}
        for q in native:
            # Name matching is a hypothesis, not proof of the runtime font.
            if not q["references"] or not p["references"]:continue
            if q["references"][0]["font"]!=p["references"][0]["font"]:continue
            for r in q["references"]:
                if r["text"] not in font:continue
                observed=ref.tight(r["mask"],r["width"],r["height"])
                result=ref.compare(observed,ref.render(r["text"],font))
                if result:rows.append(dict(font=p["id"],text=r["text"],score=result["score"]))
    scores=[r["score"] for r in rows]
    report=dict(nativeScalars=len(n),outlineScalars=len(o),newScalars=len(o-n),overlapCompared=len(rows),
                medianScore=statistics.median(scores) if scores else None,
                meanScore=statistics.mean(scores) if scores else None,rows=rows,
                limitations=["Name equality does not establish runtime selection.",
                  "Heuristic bitmap alignment omits runtime shader and kerning."])
    with a.output.open("x",encoding="utf-8") as f:json.dump(report,f,ensure_ascii=False,indent=2);f.write("\n")
    print({k:v for k,v in report.items() if k not in ("rows","limitations")})
if __name__=="__main__":main()
