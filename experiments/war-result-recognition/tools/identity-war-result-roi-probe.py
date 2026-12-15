#!/usr/bin/env python3
"""Compare structure-based alliance-name ROIs on private MSF war-result images.
OCR strings are raw hypotheses, not certified names; keep JSON output private.
"""
import argparse, hashlib, json, os, subprocess, tempfile
from pathlib import Path
from PIL import Image,ImageDraw

def rectangles(w,h,profile):
    if profile=='broad-v1':
        return {'left':[round(.10*w),round(.12*h),round(.42*w),round(.235*h)],'right':[round(.58*w),round(.12*h),round(.90*w),round(.235*h)]}
    high=w>2000;left_end=.42 if high else .38;right_start=.63 if high else .62
    if profile=='aspect-v2':y0,y1=.12,.22
    elif profile=='logical-height-v3':
        logical_h=h/(w/1536)
        if logical_h<740:y0,y1=.14,.22
        elif logical_h<900:y0,y1=.13,.21
        elif logical_h<1100:y0,y1=.12,.185
        else:y0,y1=.14,.22
    else:raise ValueError(profile)
    return {'left':[round(.10*w),round(y0*h),round(left_end*w),round(y1*h)],'right':[round(right_start*w),round(y0*h),round(.90*w),round(y1*h)]}

def tess(image,psm):
    with tempfile.NamedTemporaryFile(suffix='.png') as f:
        image.resize((image.width*2,image.height*2),Image.Resampling.BICUBIC).save(f.name)
        q=subprocess.run(['tesseract',f.name,'stdout','-l','eng','--psm',str(psm)],capture_output=True,text=True,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
    return ' '.join(q.stdout.split())

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--images',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--profiles',nargs='+',default=['broad-v1','aspect-v2','logical-height-v3'],choices=['broad-v1','aspect-v2','logical-height-v3']);p.add_argument('--visual-dir',type=Path);a=p.parse_args()
    files=sorted(x for x in a.images.iterdir() if x.suffix.lower() in {'.jpg','.jpeg','.png','.webp'});rows=[]
    for f in files:
        raw=f.read_bytes();im=Image.open(f).convert('RGB');entry={'file':f.name,'sha256':hashlib.sha256(raw).hexdigest(),'dimensions':[im.width,im.height],'profiles':{}}
        for profile in a.profiles:
            boxes=rectangles(im.width,im.height,profile);reads={};overlay=im.copy();d=ImageDraw.Draw(overlay)
            for i,(side,box) in enumerate(boxes.items()):
                d.rectangle(box,outline=(255,40,40) if side=='left' else (40,255,90),width=max(2,im.width//768));crop=im.crop(box)
                reads[side]=[{'psm':psm,'text':tess(crop,psm)} for psm in (11,7)]
            entry['profiles'][profile]={'boxes':boxes,'reads':reads}
            if a.visual_dir:
                folder=a.visual_dir/profile;folder.mkdir(parents=True,exist_ok=True);overlay.save(folder/(f.stem+'-roi.png'))
        rows.append(entry)
    report={'kind':'private-war-result-alliance-roi-ablation','unicodeVerified':False,'captureCount':len(rows),'profiles':a.profiles,'rows':rows,
      'limitations':['Exploratory war-result screen study; not integrated.','No CER or exact-name metric is calculated because the annotations are not certified.','ROIs may include crests or trophy rows; reject any crop with foreign content.','Ranking and war-result screen locators remain separate.']}
    a.out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'captureCount':len(rows),'profiles':a.profiles,'output':str(a.out)}))
if __name__=='__main__':main()
