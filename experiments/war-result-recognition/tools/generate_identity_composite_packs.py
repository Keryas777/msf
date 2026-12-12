#!/usr/bin/env python3
"""Private shaped composite references. Requires fontTools and Pillow with RAQM."""
import argparse, hashlib, io, json, unicodedata as ud
from pathlib import Path
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont, features

def build(raw, sequences, size=32, threshold=128):
    if not features.check('raqm'):
        raise RuntimeError('RAQM required for shaped sequences')
    if not 8 <= size <= 96 or not 1 <= threshold <= 255:
        raise ValueError('Invalid raster parameters')
    sequences=list(dict.fromkeys(sequences))
    if not 1 <= len(sequences) <= 512:
        raise ValueError('Invalid sequence count')
    for s in sequences:
        if not isinstance(s,str) or not 1 <= len(s) <= 16:
            raise ValueError('Invalid sequence')
        nfd=ud.normalize('NFD',s)
        if ud.category(nfd[0])[0]!='L' or not all(ud.category(c)[0]=='M' for c in nfd[1:]):
            raise ValueError('Expected a letter with optional combining marks')
    digest=hashlib.sha256(raw).hexdigest()
    selection=hashlib.sha256(json.dumps(sequences,ensure_ascii=True).encode()).hexdigest()
    with TTFont(io.BytesIO(raw)) as tt:
        name=tt['name'].getDebugName(4) or 'Unknown'
        version=tt['name'].getDebugName(5) or 'Unknown'
        cmap=tt.getBestCmap() or {}
    font=ImageFont.truetype(io.BytesIO(raw),size,layout_engine=ImageFont.Layout.RAQM)
    refs=[]; skipped=[]
    for s in sequences:
        if any(cmap.get(ord(c),'.notdef')=='.notdef' for c in s):
            skipped.append(s);continue
        x0,y0,x1,y1=font.getbbox(s,anchor='ls')
        w,h=x1-x0,y1-y0
        if w<=0 or h<=0 or w*h>65536:
            skipped.append(s);continue
        im=Image.new('L',(w,h))
        ImageDraw.Draw(im).text((-x0,-y0),s,font=font,fill=255,anchor='ls')
        mask=[int(v>=threshold) for v in im.getdata()]
        if not any(mask):
            skipped.append(s);continue
        refs.append(dict(text=s,font=name,sourceHash=digest,width=w,height=h,mask=mask,
                         metrics=[w,h,x0,-y0,font.getlength(s),1],origin='shaped-outline',
                         render=dict(size=size,threshold=threshold,layout='RAQM'),canonicalKey=ud.normalize('NFC',s)))
    return dict(id=f'composite-{digest[:16]}-{selection[:16]}-{size}-{threshold}',references=refs,
                metadata=dict(font=name,version=version,sourceHash=digest,skipped=skipped))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--font',type=Path,action='append',required=True)
    p.add_argument('--sequences',type=Path,required=True,help='Private JSON array of exact strings')
    p.add_argument('--size',type=int,default=32)
    p.add_argument('--threshold',type=int,default=128)
    a=p.parse_args()
    seq=json.loads(a.sequences.read_text(encoding='utf-8'))
    if not isinstance(seq,list):raise ValueError('Expected sequence list')
    packs=[build(f.read_bytes(),seq,a.size,a.threshold) for f in a.font]
    if len({p['id'] for p in packs})!=len(packs):raise ValueError('Duplicate font sources')
    with a.output.open('x',encoding='utf-8') as f:json.dump(packs,f,ensure_ascii=True,separators=(',',':'))
    print([(p['metadata']['font'],len(p['references']),len(p['metadata']['skipped'])) for p in packs])

if __name__=='__main__':main()
