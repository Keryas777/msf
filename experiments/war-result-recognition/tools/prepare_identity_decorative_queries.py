#!/usr/bin/env python3
"""Private supervised decorative glyph queries. Requires Pillow, NumPy, SciPy.
Annotations are visual hypotheses, not certified Unicode. Do not commit crops.
"""
import argparse, hashlib, json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import median_filter, label

def prepare(manifest, directory):
    queries=[]
    for row in manifest['rows']:
        path=directory / row['file']
        if hashlib.sha256(path.read_bytes()).hexdigest()!=row['sha256']:
            raise ValueError('Screenshot hash mismatch')
        with Image.open(path) as src:
            if list(src.size)!=row['sourceSize']:
                raise ValueError('Screenshot size mismatch')
            x0,y0,x1,y1=row['rect']
            if not (0<=x0<x1<=src.width and 0<=y0<y1<=src.height):
                raise ValueError('Invalid source crop')
            arr=np.array(src.convert('RGB').crop(row['rect']),dtype=int)
        h,w,_=arr.shape
        col=median_filter(np.median(arr[-5:],axis=0),size=(15,1),mode='nearest')
        rb=np.median(arr[:,-32:]-col[-32:],axis=1)
        dist=np.max(abs(arr-np.clip(col[None]+rb[:,None],0,255)),axis=2)
        mask=dist>=row['threshold']
        labs,_=label(mask,np.ones((3,3)))
        mask &= np.bincount(labs.ravel())[labs]>=row['minComponent']
        slope=row['slope']
        shifts=int(np.sign(slope))*np.floor((h-1-np.arange(h))*abs(slope)+row['phase']+0.5).astype(int)
        shifts-=shifts.min()
        corrected=np.zeros((h,w+shifts.max()),bool)
        for y,x in enumerate(shifts):
            corrected[y,x:x+w]=mask[y]
        x0,x1=row['correctedColumns']
        if not (0<=x0<x1<=corrected.shape[1]):
            raise ValueError('Invalid corrected columns')
        y0,y1=row.get('correctedRows',[0,corrected.shape[0]])
        if not (0<=y0<y1<=corrected.shape[0]):
            raise ValueError('Invalid corrected rows')
        b=corrected[y0:y1,x0:x1]
        yy,xx=np.where(b)
        if not len(xx):
            raise ValueError('Empty glyph')
        bounds=dict(x0=int(xx.min()+x0),y0=int(yy.min()+y0),x1=int(xx.max()+x0+1),y1=int(yy.max()+1+y0))
        q=dict(rank=row['rank'],category=row['category'],hypotheses=row['hypotheses'],width=b.shape[1],
               height=b.shape[0],mask=b.astype(int).ravel().tolist(),correctedBounds=bounds)
        if 'anchors' in row:
            q['layout']=dict(bounds=bounds,anchors=row['anchors'])
        if 'attachmentAnchors' in row:
            q['attachmentAnchors']=row['attachmentAnchors']
        if 'caseId' in row:
            q['caseId']=row['caseId']
        queries.append(q)
    return queries

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest',type=Path)
    parser.add_argument('screenshots',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    queries=prepare(json.loads(args.manifest.read_text(encoding='utf-8')),args.screenshots)
    with args.output.open('x',encoding='utf-8') as f:
        json.dump(queries,f,ensure_ascii=True,separators=(',',':'))

if __name__=='__main__':main()
