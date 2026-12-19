#!/usr/bin/env python3
"""Compare JS fusion to historical Python on frozen private scores and reads."""
import argparse, importlib.util, json, subprocess
from pathlib import Path

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("render","ocr","output"):p.add_argument("--"+k,type=Path,required=True)
    a=p.parse_args()
    spec=importlib.util.spec_from_file_location("historical",Path(__file__).with_name("identity-render-ranking-ablation.py"))
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    render=json.loads(a.render.read_text());ocr=json.loads(a.ocr.read_text())
    reference=mod.run(render,ocr)
    inputs=[]
    for row in render["details"]:
        reads=[r for r in ocr["rows"] if r["rank"]==row["rank"] and r.get("protocol")=="expanded-history"]
        inputs.append(dict(scores=row["scores"],reads=reads,baseline=row["baseline"]))
    module=Path(__file__).resolve().parents[3]/"docs/war-results-identity-visual-ranking.js"
    js="""import fs from 'node:fs'; import {pathToFileURL} from 'node:url';
await import(pathToFileURL(process.argv[1]).href);
const rows=JSON.parse(fs.readFileSync(0,'utf8'));
console.log(JSON.stringify(rows.map(r=>globalThis.WarResultsIdentityVisualRanking.fuse(r.scores,r.reads,r.baseline))));"""
    proc=subprocess.run(["node","--input-type=module","-e",js,str(module)],input=json.dumps(inputs),
                        text=True,capture_output=True,check=True)
    actual=json.loads(proc.stdout);mismatches=[]
    for ref,got in zip(reference["details"],actual):
        for key in ("ocr","visual","combined"):
            if ref["rankings"][key]!=got[key]:mismatches.append(dict(rank=ref["rank"],method=key))
        if ref["suggestions"]!=got["suggestions"]:mismatches.append(dict(rank=ref["rank"],method="gates"))
    report=dict(names=len(actual),mismatches=mismatches,scope="Frozen scores and supplied OCR reads only; rendering and OCR not compared.")
    with a.output.open("x",encoding="utf-8") as f:json.dump(report,f,indent=2);f.write("\n")
    print(json.dumps(report))
    if mismatches:raise SystemExit(1)
if __name__=="__main__":main()
