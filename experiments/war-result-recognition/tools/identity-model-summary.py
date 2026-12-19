#!/usr/bin/env python3
"""Compare model replay coverage against archived candidates without altering candidates."""
import argparse,json
from pathlib import Path

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("ocr","manifest","historical","output"):p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args()
    o=json.loads(a.ocr.read_text());manifest=json.loads(a.manifest.read_text())
    labels={str(r["rank"]):r["visualLabel"] for c in manifest["captures"] for r in c["rows"]}
    historic=json.loads(a.historical.read_text())["details"]
    covered={str(r["rank"]) for r in historic if r["expected"] in r["legacyOrder"]}
    report={"historicalCovered":len(covered),"browsers":{}}
    for b in o["browsers"]:
        configs={}
        for key in b["rows"][0]["candidates"]:
            found={str(r["rank"]) for r in b["rows"] if labels[str(r["rank"])] in r["candidates"][key]}
            primary={str(r["rank"]) for r in b["rows"] if labels[str(r["rank"])]==r["reads"][key+"-primary"]}
            psm7={str(r["rank"]) for r in b["rows"] if labels[str(r["rank"])]==r["reads"][key+"-asymmetric"]}
            direct=primary|psm7
            configs[key]={"covered":len(found),"primaryExact":len(primary),
              "psm7Exact":len(psm7),"directCovered":len(direct),
              "addedByPsm7":sorted(psm7-primary,key=int),
              "addedByGeneration":sorted(found-direct,key=int),
              "directNotGenerated":sorted(direct-found,key=int),
              "gainedVsHistorical":sorted(found-covered,key=int),"lostVsHistorical":sorted(covered-found,key=int)}
        report["browsers"][b["name"]]=configs
    first,second=o["browsers"]
    arows={str(r["rank"]):r for r in first["rows"]};brows={str(r["rank"]):r for r in second["rows"]}
    if arows.keys()!=brows.keys():raise ValueError("Mismatched fields")
    report["crossBrowserDifferent"]={k:sum(arows[i]["reads"][k]!=brows[i]["reads"][k] for i in arows)
        for k in next(iter(arows.values()))["reads"]}
    with a.output.open("x") as f:json.dump(report,f,indent=2);f.write("\n")
    print(json.dumps({b:{k:v["covered"] for k,v in c.items()} for b,c in report["browsers"].items()}))
if __name__=="__main__":main()
