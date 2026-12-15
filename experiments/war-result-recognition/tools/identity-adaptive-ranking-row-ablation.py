#!/usr/bin/env python3
"""Measure a structure-first locator on private MSF alliance-ranking captures.
The JSON output includes provisional names and OCR reads; keep it private.
"""
import argparse, hashlib, json, os, subprocess, tempfile, time, resource
from pathlib import Path
import numpy as np
from PIL import Image

def find_bands(arr, x0=432, x1=1392):
    h,w,_=arr.shape;rgb=arr[180:min(h,665),x0:x1].astype(np.int16)
    r,g,b=rgb[:,:,0],rgb[:,:,1],rgb[:,:,2]
    mask=(b>40)&(g>25)&(b*10>r*12)&(b*10>g*7)
    score=mask.sum(axis=1);smooth=np.convolve(score,np.ones(3,dtype=np.int32),mode='same')/3
    active=np.where(smooth>=650)[0];groups=[]
    for y in active:
        if groups and y-groups[-1][-1]<=7:groups[-1].append(int(y))
        else:groups.append([int(y)])
    candidates=[]
    for group in groups:
        lo,hi=group[0],group[-1]
        candidates.append({'y':180+int(round((lo+hi)/2)),'score':float(smooth[lo:hi+1].max()),'lo':180+lo,'hi':180+hi})
    candidates.sort(key=lambda x:x['score'],reverse=True);picked=[]
    for item in candidates:
        if all(abs(item['y']-other['y'])>=58 for other in picked):picked.append(item)
        if len(picked)==5:break
    return sorted(picked,key=lambda x:x['y'])

def filtered_ink_bounds(arr, top, bottom, threshold, x0=710, x1=1220):
    y0=max(0,top+4);y1=min(arr.shape[0],bottom-4);region=arr[y0:y1,x0:x1].astype(np.int16)
    if region.shape[0]<8 or region.shape[1]<20:return None
    bg=np.median(region,axis=0).astype(np.int16);fg=np.max(np.abs(region-bg[None,:,:]),axis=2)>=threshold
    coverage=fg.mean(axis=1);rule_rows=coverage>=.55;clean=fg.copy();clean[rule_rows,:]=False
    rp=clean.sum(axis=1);cut=max(4,int(rp.max()*.08)) if rp.size else 4;ys=np.where(rp>=cut)[0]
    if not len(ys):return None
    return {'y0':y0+int(ys[0]),'y1':y0+int(ys[-1])+1,'x0':x0,'x1':x1,'threshold':threshold,
            'ignoredHorizontalRuleRows':int(rule_rows.sum()),'projectionThreshold':cut}

def read_ocr(image,psm):
    with tempfile.NamedTemporaryFile(suffix='.png') as f:
        image.resize((image.width*2,image.height*2),Image.Resampling.BICUBIC).save(f.name)
        start=time.perf_counter();p=subprocess.run(['tesseract',f.name,'stdout','-l','eng','--psm',str(psm)],capture_output=True,text=True,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
        return ' '.join(p.stdout.split()),(time.perf_counter()-start)*1000

def edit_distance(a,b):
    prev=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        cur=[i]
        for j,y in enumerate(b,1):cur.append(min(prev[j]+1,cur[-1]+1,prev[j-1]+(x!=y)))
        prev=cur
    return prev[-1]

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--manifest',type=Path,required=True);ap.add_argument('--screenshots',type=Path,required=True);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--thresholds',type=int,nargs='+',default=[12,18,24]);args=ap.parse_args()
    manifest=json.loads(args.manifest.read_text(encoding='utf-8'));captures=[];timings=[];boundary_counts=[]
    for cap in manifest['captures']:
        path=args.screenshots/cap['file'];raw=path.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=cap['sha256']:raise ValueError('SHA-256 mismatch: '+path.name)
        with Image.open(path) as source:
            if source.size!=(cap['width'],cap['height']):raise ValueError('Dimension mismatch: '+path.name)
            im=source.convert('RGB');arr=np.asarray(im);bands=find_bands(arr);boundary_counts.append(len(bands));results=[]
            if len(bands)==5:
                for i,row in enumerate(cap['rows']):
                    top,bottom=bands[i]['y'],bands[i+1]['y']
                    for threshold in args.thresholds:
                        bounds=filtered_ink_bounds(arr,top,bottom,threshold)
                        if not bounds:continue
                        cy=(bounds['y0']+bounds['y1'])/2;y0=max(0,int(round(cy-29)));rect=(710,y0,1220,min(im.height,y0+58));crop=im.crop(rect)
                        for psm in (11,7):
                            text,ms=read_ocr(crop,psm);timings.append(ms)
                            results.append({'rank':row['rank'],'label':row['visualLabel'],'split':cap['split'],'threshold':threshold,'psm':psm,'text':text,'rect':list(rect),'bounds':bounds,'ocrMs':ms})
            captures.append({'file':cap['file'],'sha256':cap['sha256'],'dimensions':[im.width,im.height],'boundaryCount':len(bands),'boundaries':bands,'rows':results})
    summary={}
    for threshold in args.thresholds:
        summary[str(threshold)]={}
        for psm in (11,7):
            rows=[r for c in captures for r in c['rows'] if r['threshold']==threshold and r['psm']==psm]
            errors=sum(edit_distance(r['label'],r['text']) for r in rows);scalars=sum(len(r['label']) for r in rows)
            summary[str(threshold)][str(psm)]={'names':len(rows),'errors':errors,'referenceScalars':scalars,'CER':errors/scalars if scalars else None,'exact':sum(r['label']==r['text'] for r in rows)}
    report={'kind':'private-adaptive-ranking-row-ablation','labelsUnicodeVerified':False,'inputs':{'captureCount':len(captures),'allSourceHashesMatchedManifest':True},
      'parameters':{'cyanRules':'x=[432,1392), y=[180,665), smoothed shared rule score >=650; minimum separation 58 px','visibleRows':4,'contrastThresholds':args.thresholds,'horizontalRuleSuppression':'remove row projections with >=55% foreground occupancy','xCrop':[710,1220],'cropHeight':58,'verticalCenter':'filtered foreground envelope','ocr':['Tesseract PSM 11','Tesseract PSM 7']},
      'boundaryCounts':{'fiveRules':sum(n==5 for n in boundary_counts),'captures':len(captures)},'summary':summary,
      'timing':{'calls':len(timings),'medianOCRms':sorted(timings)[len(timings)//2] if timings else None,'p95OCRms':sorted(timings)[int(.95*(len(timings)-1))] if timings else None,'maxRSSKiB':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss},
      'baseline':{'protocol':'510x58 RGB expanded-history','PSM11':{'errors':96,'exact':22},'PSM7':{'errors':99,'exact':21}},
      'captures':captures,'limitations':['Ranking-screen study only; do not apply to war-result screens.','The row and contrast thresholds are exploratory, not production parameters.','OCR output includes private provisional labels; keep output outside GitHub.','The 40 screenshot-derived rows are development data; no independent qualification.']}
    args.out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'summary':summary,'boundaryCounts':report['boundaryCounts'],'timing':report['timing'],'output':str(args.out)}))
if __name__=='__main__':main()
