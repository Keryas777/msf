import argparse, concurrent.futures, hashlib, json, os, subprocess, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, label, find_objects


def ink_mask(image):
    gray=np.asarray(image.convert('L'),dtype=np.float32)
    return np.abs(gray-gaussian_filter(gray,sigma=(3.0,14.0),mode='nearest'))>8.0


def find_bounds(mask):
    labels,n=label(mask,structure=np.ones((3,3),dtype=np.uint8))
    objects=find_objects(labels)
    comps=[]
    for idx,sl in enumerate(objects,1):
        if sl is None:continue
        y0,y1=sl[0].start,sl[0].stop;x0,x1=sl[1].start,sl[1].stop
        area=int((labels[sl]==idx).sum())
        if area<3 or y1-y0<2 or x1-x0<2:continue
        comps.append({'x0':x0,'x1':x1,'y0':y0,'y1':y1,'area':area,'cy':(y0+y1)/2,'h':y1-y0})
    return comps


def adaptive_rect(image,row,params):
    x0,y0,x1,y1=row['rect'];W,H=image.size
    probe=(max(0,x0),max(0,y0-params['maxTop']),min(W,x1+params['maxRight']),min(H,y1+params['maxBottom']))
    crop=image.crop(probe);mask=ink_mask(crop);comps=find_bounds(mask)
    px,py=probe[:2];base_y0=y0-py;base_y1=y1-py;base_x0=x0-px;base_x1=x1-px
    # Estimate the text baseline band and cap height from components inside the historical rectangle.
    core=[c for c in comps if base_x0<=c['x0']<base_x1 and base_y0<=c['cy']<=base_y1 and c['h']>=4]
    if not core:
        return row['rect'],{'reason':'no-core-components','probeRect':list(probe),'componentCount':len(comps)}
    heights=[c['h'] for c in core if c['area']>=6 and c['h']<=base_y1-base_y0]
    cap=float(np.median(heights)) if heights else 20.0
    cap=max(8.0,min(32.0,cap))
    # Main line location is chosen from the densest central row band, not the expected text.
    proj=mask[base_y0:base_y1,base_x0:base_x1].sum(axis=1)
    band=max(3,int(round(cap*.28)))
    smoothed=np.convolve(proj,np.ones(band)/band,mode='same')
    peak=int(np.argmax(smoothed))+base_y0
    # Keep glyph-body components near that line; then form the strongest left-to-right cluster.
    body=[c for c in comps if c['x1']>base_x0 and c['x0']<base_x1+params['maxRight'] and
          abs(c['cy']-peak)<=cap*.72 and c['h']>=cap*.24 and c['h']<=cap*1.55 and c['area']>=params['minArea']]
    body.sort(key=lambda c:(c['x0'],c['x1']))
    groups=[];current=[];end=-1
    for c in body:
        if current and c['x0']-end>cap*params['maxGapScale']:
            groups.append(current);current=[]
        current.append(c);end=max(end,c['x1'])
    if current:groups.append(current)
    groups=[g for g in groups if any(c['x0']<base_x1 and c['x1']>base_x0 for c in g)]
    if not groups:
        return row['rect'],{'reason':'no-line-group','probeRect':list(probe),'capHeight':cap,'peakY':peak,'componentCount':len(comps)}
    group=max(groups,key=lambda g:(sum(c['area'] for c in g),max(c['x1'] for c in g)-min(c['x0'] for c in g)))
    # Attach small marks to a selected body glyph by horizontal overlap and vertical proximity.
    attached=list(group)
    for c in comps:
        if c in group or c['h']>cap*.72 or c['area']<2:continue
        for b in group:
            overlap=max(0,min(c['x1'],b['x1'])-max(c['x0'],b['x0']))
            if overlap>=min(c['x1']-c['x0'],b['x1']-b['x0'])*.35 and abs(c['cy']-b['cy'])<=cap*1.2:
                attached.append(c);break
    gx0=min(c['x0'] for c in group);gx1=max(c['x1'] for c in group)
    gy0=min(c['y0'] for c in attached);gy1=max(c['y1'] for c in attached)
    pad=max(2,int(round(cap*params['padScale'])))
    rx0=x0
    rx1=min(W,max(x1,px+gx1+pad))
    ry0=max(0,min(y0,py+gy0-pad))
    ry1=min(H,max(y1,py+gy1+pad))
    return [rx0,ry0,rx1,ry1],{'reason':'component-line','probeRect':list(probe),'capHeight':round(cap,2),'linePeakY':peak+py,
        'componentCount':len(comps),'coreComponents':len(core),'lineComponents':len(group),'attachedMarks':len(attached)-len(group),
        'addedInkPixels':{'top':int(mask[:base_y0].sum()),'right':int(mask[:,base_x1:].sum()),'bottom':int(mask[base_y1:,:].sum())},
        'selectedBounds':[px+gx0,py+gy0,px+gx1,py+gy1]}


def run(args):
    manifest=json.loads(args.manifest.read_text());tasks=[]
    for capture in manifest['captures']:
        path=args.screenshots/capture['file'];raw=path.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=capture['sha256']:raise ValueError('SHA mismatch '+path.name)
        with Image.open(path) as src:
            if src.size!=(capture['width'],capture['height']):raise ValueError('Dimension mismatch '+path.name)
            image=src.convert('RGB')
            for row in capture['rows']:
                rect,diag=adaptive_rect(image,row,{'maxTop':16,'maxRight':160,'maxBottom':16,'maxGapScale':args.max_gap,'minArea':args.min_area,'padScale':args.pad_scale})
                crop=image.crop(tuple(rect)).resize(((rect[2]-rect[0])*2,(rect[3]-rect[1])*2),Image.Resampling.BICUBIC)
                tasks.append({'rank':row['rank'],'label':row['visualLabel'],'split':capture['split'],'rect':rect,'manifestRect':row['rect'],'diagnostics':diag,'image':crop})
    def read(task):
        out=[]
        with tempfile.NamedTemporaryFile(suffix='.png') as f:
            task['image'].save(f.name)
            for psm in (11,7):
                proc=subprocess.run(['tesseract',f.name,'stdout','-l','eng','--psm',str(psm),'tsv'],capture_output=True,text=True,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
                words=[]
                for line in proc.stdout.splitlines()[1:]:
                    c=line.split('\t',11)
                    if len(c)==12 and c[11].strip():
                        try:
                            if float(c[10])>=0:words.append(c[11])
                        except ValueError:pass
                out.append({'psm':psm,'text':' '.join(words)})
        return {k:v for k,v in task.items() if k not in ('image','label')}|{'label':task['label'],'reads':out}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex: rows=list(ex.map(read,tasks))
    def dist(a,b):
        x=list(a);y=list(b);p=list(range(len(y)+1))
        for i,c in enumerate(x,1):
            n=[i]
            for j,d in enumerate(y,1):n.append(min(n[-1]+1,p[j]+1,p[j-1]+(c!=d)))
            p=n
        return p[-1]
    summary={}
    for psm in (11,7):
        for split in ('development','reserved-for-later-validation','all'):
            sel=[r for r in rows if split=='all' or r['split']==split]
            if not sel:continue
            errs=sum(dist(r['label'],next(x['text'] for x in r['reads'] if x['psm']==psm)) for r in sel)
            exa=sum(r['label']==next(x['text'] for x in r['reads'] if x['psm']==psm) for r in sel)
            summary[f'PSM{psm}/{split}']={'names':len(sel),'errors':errs,'referenceScalars':sum(len(r['label']) for r in sel),'exact':exa}
    report={'kind':'private-adaptive-crop-component-probe','labelsUnicodeVerified':False,'parameters':{'maxTop':16,'maxRight':160,'maxBottom':16,'maxGapScale':args.max_gap,'minArea':args.min_area,'padScale':args.pad_scale},'summary':summary,'rows':rows,
            'limitations':['Rejected exploratory connected-component selector; no text semantics or expected labels used for geometry.','Contrast components can include adjacent interface elements; this is not a qualified ROI detector.','All provisional labels, and the reserved 12 are not independent.']}
    args.output.write_text(json.dumps(report,ensure_ascii=False,separators=(',',':'))+'\n')
    print(json.dumps({'summary':summary,'output':str(args.output)}))

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--manifest',type=Path,required=True);ap.add_argument('--screenshots',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--max-gap',type=float,default=1.25);ap.add_argument('--min-area',type=int,default=4);ap.add_argument('--pad-scale',type=float,default=.12);run(ap.parse_args())
