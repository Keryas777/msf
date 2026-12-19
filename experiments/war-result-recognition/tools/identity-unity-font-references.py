#!/usr/bin/env python3
"""Generate private glyph references from embedded Unity fonts, without labels."""
import argparse, hashlib, io, json
from pathlib import Path
import UnityPy
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

DEFAULT_RANGES=[(0x20,0x24f),(0x300,0x52f),(0x1e00,0x206f),(0x20a0,0x22ff),(0x2500,0x27bf)]
def interval(value):
    a,b=value.split(":");lo,hi=int(a,16),int(b,16)
    if not 0<=lo<=hi<=0x10ffff:raise argparse.ArgumentTypeError("Invalid Unicode interval")
    return lo,hi
def generate(source,names,ranges,size):
    packs=[]
    for obj in UnityPy.load(str(source)).objects:
        if obj.type.name!="Font":continue
        font=obj.read()
        if names and font.m_Name not in names:continue
        raw=bytes(font.m_FontData or b"")
        if not raw:continue
        with TTFont(io.BytesIO(raw)) as tt:cmap=tt.getBestCmap() or {}
        face=ImageFont.truetype(io.BytesIO(raw),size);refs=[];digest=hashlib.sha256(raw).hexdigest()
        for cp,glyph in sorted(cmap.items()):
            if glyph==".notdef" or not any(lo<=cp<=hi for lo,hi in ranges):continue
            ch=chr(cp)
            if ch.isspace():continue
            x0,y0,x1,y1=face.getbbox(ch,anchor="ls");w,h=x1-x0,y1-y0
            if w<=0 or h<=0 or w*h>65536:continue
            im=Image.new("L",(w,h));ImageDraw.Draw(im).text((-x0,-y0),ch,font=face,fill=255,anchor="ls")
            mask=[int(v>=128) for v in im.getdata()]
            if not any(mask):continue
            refs.append(dict(text=ch,font=font.m_Name,sourceHash=digest,width=w,height=h,mask=mask,
                             metrics=[w,h,x0,-y0,face.getlength(ch),1],origin="embedded-outline-raster"))
        packs.append(dict(id=font.m_Name+"-outline-"+digest[:12],references=refs,
                          metadata=dict(sourceHash=digest,size=size,threshold=128,ranges=ranges)))
    return packs
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--unity-data",type=Path,required=True)
    p.add_argument("--font",action="append",default=[]);p.add_argument("--range",type=interval,action="append")
    p.add_argument("--size",type=int,default=32);p.add_argument("--output",type=Path,required=True);a=p.parse_args()
    if not 16<=a.size<=96:p.error("size must be between 16 and 96")
    packs=generate(a.unity_data,a.font,a.range or DEFAULT_RANGES,a.size)
    with a.output.open("x",encoding="utf-8") as f:json.dump(packs,f,ensure_ascii=True,separators=(",",":"))
    print(json.dumps({p["id"]:len(p["references"]) for p in packs}))
if __name__=="__main__":main()
