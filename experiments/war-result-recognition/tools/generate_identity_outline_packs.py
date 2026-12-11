#!/usr/bin/env python3
"""Offline outline references. Requires fonttools, Pillow. Never publish font binaries or generated private packs."""
import argparse, hashlib, io, json, re, struct, unicodedata
from pathlib import Path
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

# Fixed coverage before looking at screenshot labels. No full CJK or emoji rendering.
RANGES = [(0x21,0x7e),(0xa1,0x24f),(0x2b0,0x2ff),(0x370,0x52f),(0x1d00,0x1dbf),(0x1e00,0x1eff),(0x2000,0x218f),(0x2460,0x24ff),(0x25a0,0x27bf),(0x1d400,0x1d7ff)]

def selected(cp):
    return any(lo <= cp <= hi for lo,hi in RANGES) and unicodedata.category(chr(cp))[0] not in 'CMZ'

def embedded_fonts(asset):
    # The input is the decompressed serialized resources.assets, not a Unity bundle.
    if hashlib.sha256(asset).hexdigest() != '0d9264f46a5292862cc8282ff69b8101d06b0c34f1b9f1936dc1a5e90d32b808':
        raise ValueError('Unrecognized resources.assets revision')
    for match in re.finditer(rb'\x00\x01\x00\x00|OTTO',asset):
        p=match.start()
        if p+12>len(asset): continue
        n=struct.unpack_from('>H',asset,p+4)[0]
        if not 5<=n<=100 or p+12+16*n>len(asset): continue
        tables=[struct.unpack_from('>4sIII',asset,p+12+16*i) for i in range(n)]
        if not {b'head',b'name',b'cmap',b'maxp'} <= {t[0] for t in tables}: continue
        size=max(o+l for _,_,o,l in tables)
        if p+size>len(asset): continue
        yield asset[p:p+size]

def build_font(raw, origin, size=32, threshold=128, codepoints=None):
    if not 8<=size<=96 or not 1<=threshold<=255: raise ValueError('Invalid raster parameters')
    if codepoints is not None:
        codepoints=set(codepoints)
        if not codepoints or len(codepoints)>512 or any(not 0 <= cp <= 0x10ffff or 0xd800 <= cp <= 0xdfff for cp in codepoints):
            raise ValueError('Invalid explicit Unicode selection')
    digest=hashlib.sha256(raw).hexdigest()
    with TTFont(io.BytesIO(raw)) as tt:
        name=tt['name'].getDebugName(4) or 'Unknown'
        version=tt['name'].getDebugName(5) or 'Unknown'
        cmap=tt.getBestCmap() or {}
        license_text=tt['name'].getDebugName(13) or ''
    meta=dict(font=name,version=version,sourceHash=digest,origin=origin,cmapCount=len(cmap),licenseText=license_text)
    pack=dict(id=f'{origin}-{digest[:16]}-{size}-{threshold}',references=[],metadata=meta)
    if codepoints is not None:
        selection=','.join(f'{cp:X}' for cp in sorted(codepoints))
        pack['id']+='-selected-'+hashlib.sha256(selection.encode()).hexdigest()[:16]
        meta['explicitCodepoints']=[f'U+{cp:04X}' for cp in sorted(codepoints)]
    # Bitmap/color fonts remain separate; explicit selection may query CJK fonts.
    if name.startswith('Noto Color Emoji') or (codepoints is None and name.startswith(('Noto Sans SC','Noto Sans TC','Noto Sans JP','Noto Sans KR'))):
        meta['skipped']='cjk-or-color-font';return pack
    font=ImageFont.truetype(io.BytesIO(raw),size)
    for cp in sorted(cmap):
        if (cp not in codepoints if codepoints is not None else not selected(cp)) or cmap[cp]=='.notdef': continue
        ch=chr(cp)
        x0,y0,x1,y1=font.getbbox(ch,anchor='ls')
        if x1<=x0 or y1<=y0: continue
        w,h=x1-x0,y1-y0
        if w*h>65536: raise ValueError('Oversize outline')
        im=Image.new('L',(w,h))
        ImageDraw.Draw(im).text((-x0,-y0),ch,font=font,fill=255,anchor='ls')
        mask=[int(v>=threshold) for v in im.getdata()]
        if any(mask):
            pack['references'].append(dict(text=ch,font=name,sourceHash=digest,width=w,height=h,mask=mask,metrics=[w,h,x0,-y0,font.getlength(ch),1],origin=origin,render=dict(size=size,threshold=threshold)))
    return pack

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('output',type=Path)
    ap.add_argument('--resources',type=Path)
    ap.add_argument('--font',type=Path,action='append',default=[])
    ap.add_argument('--size',type=int,default=32)
    ap.add_argument('--threshold',type=int,default=128)
    ap.add_argument('--codepoint',action='append',default=[],help='Explicit hexadecimal Unicode scalar, e.g. U+06DE; repeat up to 512')
    args=ap.parse_args()
    codepoints={int(cp.upper().removeprefix('U+'),16) for cp in args.codepoint} if args.codepoint else None
    sources=[]
    if args.resources: sources.extend((b,'msf-outline') for b in embedded_fonts(args.resources.read_bytes()))
    sources.extend((f.read_bytes(),'external-outline') for f in args.font)
    packs=[];seen=set()
    for b,origin in sources:
        key=(hashlib.sha256(b).hexdigest(),origin)
        if key in seen: continue
        seen.add(key)
        packs.append(build_font(b,origin,args.size,args.threshold,codepoints))
    with args.output.open('x',encoding='utf-8') as f: json.dump(packs,f,ensure_ascii=True,separators=(',',':'))
    print(json.dumps([dict(p['metadata'],references=len(p['references'])) for p in packs],ensure_ascii=True,indent=2))

if __name__=='__main__':main()
