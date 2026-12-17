#!/usr/bin/env python3
"""Portable reference for the bounded browser bitmap renderer and alignment."""
import json, math, sys

def rnd(n): return math.floor(n+.5)

def tight(mask,w,h):
    points=[(i%w,i//w) for i,v in enumerate(mask) if v]
    if not points:return None
    x0=min(x for x,y in points);x1=max(x for x,y in points)
    y0=min(y for x,y in points);y1=max(y for x,y in points)
    return dict(width=x1-x0+1,height=y1-y0+1,
                mask=[int(bool(mask[y*w+x])) for y in range(y0,y1+1) for x in range(x0,x1+1)])

def resize(src,w,h):
    return dict(width=w,height=h,mask=[int(bool(src["mask"][
        min(src["height"]-1,y*src["height"]//h)*src["width"]+
        min(src["width"]-1,x*src["width"]//w)])) for y in range(h) for x in range(w)])

def render(text,font):
    cap=font.get("A",{}).get("metrics",[0,0])[1]
    if cap<=0:return None
    pen=2;missing=0;placements=[]
    for ch in text:
        ref=font.get(ch)
        if ch.isspace():pen+=8;continue
        if not ref or len(ref.get("metrics",[]))<5 or not ref.get("width") or not ref.get("height"):
            missing+=1;pen+=12;continue
        w,h,bx,by,advance=ref["metrics"][:5];f=24/cap
        if w<=0 or h<=0 or advance<0:missing+=1;pen+=12;continue
        width=max(1,rnd(w*f));height=max(1,rnd(h*f))
        if width>100 or height>48 or pen>600:return None
        placements.append((ref,rnd(pen+bx*f),rnd(32-by*f),width,height));pen+=advance*f
    if not placements or pen>600:return None
    width=max(1,math.ceil(pen+30));height=64;mask=[0]*(width*height)
    for ref,px,py,w,h in placements:
        glyph=resize(ref,w,h)["mask"]
        for y in range(h):
            for x in range(w):
                xx=px+x;yy=py+y
                if 0<=xx<width and 0<=yy<height and glyph[y*w+x]:mask[yy*width+xx]=1
    result=tight(mask,width,height)
    if result:result["missing"]=missing
    return result

def compare(observed,rendered):
    if not observed or not rendered or observed["width"]>512 or observed["height"]>96:return None
    ow=observed["width"];oh=observed["height"];obs=observed["mask"];total=sum(bool(v) for v in obs);best=None
    if not total:return None
    for stretch in (.92,1,1.08):
        scale=oh/rendered["height"]*stretch;w=max(1,rnd(rendered["width"]*scale));h=max(1,rnd(rendered["height"]*scale))
        if w>ow*2+20 or w>1024 or h>128:continue
        sample=resize(rendered,w,h)["mask"]
        for dx in (-2,0,2):
            for dy in (-1,0,1):
                x=rnd((ow-w)/2)+dx;y=rnd((oh-h)/2)+dy;count=0;intersection=0
                for sy in range(h):
                    for sx in range(w):
                        xx=x+sx;yy=y+sy
                        if sample[sy*w+sx] and 0<=xx<ow and 0<=yy<oh:
                            count+=1;intersection+=bool(obs[yy*ow+xx])
                if not count:continue
                dice=2*intersection/(count+total)
                score=dice-.25*abs(w-ow)/ow-.12*rendered["missing"]
                if best is None or score>best["score"]:
                    best=dict(score=score,dice=dice,alignment=dict(x=x,y=y,width=w,height=h,stretch=stretch))
    return best

if __name__=="__main__":
    data=json.load(sys.stdin);out=[]
    for item in data:
        rendered=render(item["text"],{r["text"]:r for r in item["references"]})
        out.append(compare(tight(item["mask"],item["width"],item["height"]),rendered))
    json.dump(out,sys.stdout)
