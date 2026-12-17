#!/usr/bin/env python3
"""Measure sensitivity of estimated glyph colors to small box shifts."""
import argparse
import importlib.util
import json
from pathlib import Path
import numpy as np

spec = importlib.util.spec_from_file_location("render",Path(__file__).with_name("identity-render-sequence-study.py"))
render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(render)


def color(mask,rgb,box,dx=0,dy=0):
    x0,y0,x1,y1=box
    a,b=max(0,x0+dx),min(mask.shape[1],x1+dx)
    c,d=max(0,y0+dy),min(mask.shape[0],y1+dy)
    if a>=b or c>=d:
        return None
    samples=rgb[c:d,a:b][mask[c:d,a:b]]
    return np.median(samples,axis=0) if len(samples)>=5 else None


def study(crops,reads,report):
    by_rank={row["rank"]:row["reads"] for row in reads}
    provenance={row["rank"]:list(row["provenance"].values()) for row in report["details"]}
    details=[]
    for crop in crops:
        rank=crop["rank"]
        rgba=np.asarray(crop["rgba"],dtype=np.uint8).reshape(crop["height"],crop["width"],4)
        mask=render.foreground(rgba,by_rank[rank])
        boxes={}
        for candidate in provenance.get(rank,[]):
            evidence=candidate["edit"]["evidence"]
            box=evidence.get("box")
            anchor=evidence.get("anchor")
            if box and anchor:
                boxes[(tuple(box),anchor)]=evidence
        for box,anchor in boxes:
            initial=color(mask,rgba[...,:3],box)
            if initial is None:
                continue
            shifts=[color(mask,rgba[...,:3],box,dx,dy) for dx,dy in ((-2,0),(2,0),(0,-2),(0,2))]
            distances=[float(np.linalg.norm(shift-initial)) for shift in shifts if shift is not None]
            details.append(dict(rank=rank,box=box,anchor=anchor,shiftsMeasured=len(distances),
                                maxRgbDistance=max(distances,default=None)))
    measured=[r["maxRgbDistance"] for r in details if r["maxRgbDistance"] is not None]
    return dict(kind="private-identity-color-assignment-stability-v1",
                regions=len(details),names=len({r["rank"] for r in details}),
                medianMaxRgbDistance=float(np.median(measured)) if measured else None,
                unstableBeyond20=sum(d>20 for d in measured),details=details)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ("crops","reads","report","output"):
        parser.add_argument("--"+key,required=True)
    args=parser.parse_args()
    read=lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
    report=study(read(args.crops),read(args.reads),read(args.report))
    Path(args.output).write_text(json.dumps(report,indent=2),encoding="utf-8")
