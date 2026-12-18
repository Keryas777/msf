#!/usr/bin/env python3
"""Attribute absent browser hypotheses after evaluation, using private labels only here."""
import argparse,json
from collections import Counter
from pathlib import Path


def distance(a,b):
    row=list(range(len(b)+1))
    for i,c in enumerate(a,1):
        nxt=[i]
        for j,d in enumerate(b):nxt.append(min(nxt[-1]+1,row[j+1]+1,row[j]+(c!=d)))
        row=nxt
    return row[-1]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("ocr","manifest","historical","output"):p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args()
    o=json.loads(a.ocr.read_text());m=json.loads(a.manifest.read_text())
    labels={r["rank"]:r["visualLabel"] for cap in m["captures"] for r in cap["rows"]}
    historical={r["rank"]:r["covered"] for r in json.loads(a.historical.read_text())["details"]}
    output={}
    for browser in o["browsers"]:
        details=[]
        for r in browser["rows"]:
            expected=labels[r["rank"]]
            if not historical[r["rank"]] or expected in r["candidatesProgressive"]:continue
            reads=[r["jsCanvas11"],r["jsCanvas7"]]+([r["gray"]] if r["gray"] is not None else [])
            base=reads[0] or next((x for x in reads if x),"")
            if expected in reads:reason="read-excluded-by-budget-or-length"
            elif not any(len(t)==len(expected) for t in reads):reason="no-read-with-reference-length"
            elif len(base)==len(expected) and sum(x!=y for x,y in zip(base,expected))>1:reason="multiple-substitutions-or-unobserved-characters"
            else:reason="unobserved-substitution-or-generation-limit"
            details.append(dict(rank=r["rank"],reason=reason,readDistances=[distance(t,expected) for t in reads]))
        output[browser["name"]]=dict(missing=len(details),reasons=dict(Counter(r["reason"] for r in details)),details=details)
    with a.output.open("x",encoding="utf-8") as f:json.dump(output,f,indent=2);f.write("\n")
    print(json.dumps({k:v["reasons"] for k,v in output.items()}))

if __name__=="__main__":main()
