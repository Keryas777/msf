#!/usr/bin/env python3
"""Audit targeted OCR-box geometry, path ambiguity, mask spill, and exact-engine top-k.
All inputs and output are private. It publishes only aggregate results when copied into docs.
"""
import argparse,json
from collections import defaultdict
from pathlib import Path
PROFILES=('sensitive-local-background','adaptive-core','selective-threshold-120')
def levenshtein_tables(a,b):
    n,m=len(a),len(b);f=[[0]*(m+1) for _ in range(n+1)]
    for i in range(n+1):f[i][0]=i
    for j in range(m+1):f[0][j]=j
    for i in range(1,n+1):
        for j in range(1,m+1):f[i][j]=min(f[i-1][j]+1,f[i][j-1]+1,f[i-1][j-1]+(a[i-1]!=b[j-1]))
    s=[[0]*(m+1) for _ in range(n+1)]
    for i in range(n,-1,-1):s[i][m]=n-i
    for j in range(m,-1,-1):s[n][j]=m-j
    for i in range(n-1,-1,-1):
        for j in range(m-1,-1,-1):s[i][j]=min(s[i+1][j]+1,s[i][j+1]+1,s[i+1][j+1]+(a[i]!=b[j]))
    return f,s,f[n][m]
def possible_label_chars(a,b,f,s,d,i):
    out=set()
    for j in range(len(b)+1):
        if f[i][j]+1+s[i+1][j]==d:out.add(None)
        if j<len(b) and f[i][j]+(a[i]!=b[j])+s[i+1][j+1]==d:out.add(b[j])
    return out

def overlap(a,b):
    w=max(0,min(a['x1'],b['x1'])-max(a['x0'],b['x0']));h=max(0,min(a['y1'],b['y1'])-max(a['y0'],b['y0']))
    return w*h

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--queries',type=Path,required=True);p.add_argument('--mask-audit',type=Path,required=True);p.add_argument('--matcher',type=Path,required=True);p.add_argument('--shear',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    q=json.loads(a.queries.read_text());m=json.loads(a.mask_audit.read_text());e=json.loads(a.matcher.read_text());sh=json.loads(a.shear.read_text())
    if sh.get('execution',{}).get('engineBlob')!='42ac744cbe1744bb13f7f288dc51cf66e00baee4':raise ValueError('Unexpected engine blob in shear report')
    qrows={r['rank']:r for r in q['rows'] if r['protocol']=='expanded-history'};mrows={r['rank']:r for r in m['rows']};erows={r['rank']:r for r in e['rows'] if r['protocol']=='expanded-history'};srows={r['rank']:r for r in sh['rows']}
    stats={'targets':0,'boxOverlapAny':0,'boxOverlapAreaAtLeast10Percent':0,'alignmentUnique':0,'alignmentAmbiguous':0,'alignmentUnmapped':0,
      'maskSpill':{pid:{'any':0,'atLeast10Percent':0} for pid in PROFILES},'matcher':defaultdict(lambda:{'n':0,'top1':0,'top5':0,'accepted':0,'acceptedCorrect':0,'acceptedWrong':0})}
    for rank,qr in qrows.items():
        atext=list(qr['baseCharacterSequence']);btext=list(qr['label']);forward,backward,d=levenshtein_tables(atext,btext);boxes=qr['baseCharacterBoxes']
        for target in qr['targetPositions']:
            idx=target['index'];box=target['bbox'];area=max(1,(box['x1']-box['x0'])*(box['y1']-box['y0']));stats['targets']+=1
            overlaps=[overlap(box,other['bbox'])/area for j,other in enumerate(boxes) if j!=idx]
            if any(x>0 for x in overlaps):stats['boxOverlapAny']+=1
            if any(x>=.10 for x in overlaps):stats['boxOverlapAreaAtLeast10Percent']+=1
            chars=possible_label_chars(atext,btext,forward,backward,d,idx)
            if len(chars)==1 and None not in chars:label=next(iter(chars));stats['alignmentUnique']+=1
            elif chars=={None} or not chars:label=None;stats['alignmentUnmapped']+=1
            else:label=None;stats['alignmentAmbiguous']+=1
            mt=next(x for x in mrows[rank]['targets'] if x['index']==idx)
            for pid in PROFILES:
                qmask=mt['masks'][pid]['tight'];total=outside=0;bb=target['bbox']
                for y,line in enumerate(qmask['rows']):
                    yy=qmask['y0']+y+.5
                    for x,ch in enumerate(line):
                        if ch=='1':
                            total+=1;xx=qmask['x0']+x+.5
                            if not(bb['x0']<=xx<=bb['x1'] and bb['y0']<=yy<=bb['y1']):outside+=1
                ratio=outside/max(1,total)
                stats['maskSpill'][pid]['any']+=int(outside>0);stats['maskSpill'][pid]['atLeast10Percent']+=int(ratio>=.10)
            if label is None:continue
            for strategy,source in [('tolerant-shape',erows[rank]),('shear-tolerant',srows[rank])]:
                target_result=next(x for x in source['targets'] if x['index']==idx)
                for pid in PROFILES:
                    r=(target_result['reads'][pid] if strategy=='tolerant-shape' else target_result['profiles'][pid][strategy])
                    key=f"{qr['split']}/{pid}/{strategy}";s=stats['matcher'][key];s['n']+=1
                    s['top1']+=int(bool(r.get('top1')) and r['top1']['text']==label)
                    s['top5']+=int(any(x['text']==label for x in r.get('top5',[])))
                    if r.get('text') is not None:
                        s['accepted']+=1;s['acceptedCorrect']+=int(r['text']==label);s['acceptedWrong']+=int(r['text']!=label)
    out={'kind':'private-identity-glyph-input-chain-audit','unicodeVerified':False,'sourceEngineBlob':'42ac744cbe1744bb13f7f288dc51cf66e00baee4','summary':{**stats,'matcher':dict(stats['matcher'])},
      'definitions':{'boxOverlap':'target OCR box intersects any other base PSM11 character box, excluding its own index','maskSpill':'fraction of query-mask foreground pixel centers lying outside that same target OCR box','alignment':'all optimal Levenshtein alignments between base OCR sequence and provisional visual transcript; only a target mapped to one label scalar across all paths is evaluated'},
      'limitations':['All labels are provisional visual transcripts, never Unicode-certified by this tool.','Overlap is a geometric warning, not proof that neighboring glyph pixels are present.','The 79-path-unique positions remain a selected development subset; reserved rows were already inspected.','Top-k is candidate coverage, not an automatically selected identity.']}
    a.out.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'summary':out['summary'],'output':str(a.out)},ensure_ascii=False))
if __name__=='__main__':main()
