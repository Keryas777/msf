'use strict';
const fs=require('node:fs');
const crypto=require('node:crypto');
const enginePath=require.resolve('../../../docs/war-results-identity-engine.js');
const source=fs.readFileSync(enginePath);
const actualEngineBlob=crypto.createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
const expectedEngineBlob='42ac744cbe1744bb13f7f288dc51cf66e00baee4';
if(actualEngineBlob!==expectedEngineBlob)throw Error(`Expected engine blob ${expectedEngineBlob}, got ${actualEngineBlob}`);
if(process.argv.length<6)throw Error('Usage: node identity-shear-targeted-glyphs.cjs QUERIES CROPS PACK OUTPUT.json');
require('../../../docs/war-results-identity-engine.js');
const engine=globalThis.WarResultsIdentityEngine;
const [queryPath,cropPath,packPath,outPath]=process.argv.slice(2);
const q=JSON.parse(fs.readFileSync(queryPath,'utf8'));
const crops=new Map(JSON.parse(fs.readFileSync(cropPath,'utf8')).map(r=>[r.rank,r]));
const lib=engine.createGlyphLibrary(JSON.parse(fs.readFileSync(packPath,'utf8')));
function prep(c){const image={width:c.width,height:c.height,data:Uint8ClampedArray.from(c.rgba)};return [
 ['sensitive-local-background',engine.prepareIdentityMask(image,{maskStrategy:'local-background',localThresholdFloor:24,confirmBlankMargins:true})],
 ['adaptive-core',engine.prepareIdentityMask(image,{maskStrategy:'adaptive-core',localThresholdFloor:24,confirmBlankMargins:true,coreFraction:.75,coreRadius:7})],
 ['selective-threshold-120',engine.prepareIdentityMask(image,{threshold:120})]];}
function tight(mask,w,h,b){const x0=Math.max(0,Math.floor(b.x0)-2),x1=Math.min(w,Math.ceil(b.x1)+2),y0=Math.max(0,Math.floor(b.y0)-2),y1=Math.min(h,Math.ceil(b.y1)+2);let l=x1,t=y1,r=0,d=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(mask[y*w+x]){l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);d=Math.max(d,y+1);}if(r<=l||d<=t)return null;const m=new Uint8Array((r-l)*(d-t));for(let y=t;y<d;y++)for(let x=l;x<r;x++)m[(y-t)*(r-l)+x-l]=mask[y*w+x];return {width:r-l,height:d-t,mask:m,foregroundPixels:m.reduce((a,b)=>a+b,0),bounds:[l,t,r,d]};}
const rows=[],times=[];const started=performance.now();
for(const row of q.rows.filter(r=>r.protocol==='expanded-history')){const c=crops.get(row.rank);if(!c)throw Error('Missing crop '+row.rank);const profiles=prep(c);const targets=[];for(const t of row.targetPositions){const results={};for(const [profileId,p] of profiles){const x=tight(p.mask,c.width,c.height,t.bbox);if(!x){results[profileId]={status:'empty'};continue;}const out={query:{bounds:x.bounds,width:x.width,height:x.height,foregroundPixels:x.foregroundPixels},warnings:p.diagnostics.warnings??{}};for(const strategy of ['tolerant-shape','shear-tolerant']){const now=performance.now(),m=lib.match(x,{strategy,minScore:.90,minMargin:.04});times.push(performance.now()-now);out[strategy]={reason:m.reason,text:m.text,top1:m.candidates[0]??null,top5:m.candidates,diagnostics:m.diagnostics};}results[profileId]=out;}targets.push({index:t.index,observed:t.observed,bbox:t.bbox,profiles:results});}rows.push({rank:row.rank,split:row.split,label:row.label,baseText:row.baseText,targets});}
times.sort((a,b)=>a-b);const qtile=p=>times[Math.min(times.length-1,Math.ceil(times.length*p)-1)];
const report={kind:'private-expanded-targeted-glyph-shear-ablation-v1',unicodeVerified:false,execution:{engineBlob:actualEngineBlob,nodeVersion:process.version,referenceCount:lib.referenceCount,queries:times.length,wallDurationMs:performance.now()-started,maxRSSKiB:process.resourceUsage().maxRSS,medianMatchMs:qtile(.5),p95MatchMs:qtile(.95),matchCache:lib.matchCacheStats()},profiles:['sensitive-local-background','adaptive-core','selective-threshold-120'],strategies:['tolerant-shape','shear-tolerant'],thresholds:{minScore:.90,minMargin:.04},rows,limitations:['Masks and OCR boxes are reused; only the engine shear-tolerant transformation differs.','Manual output labels and visual transcripts are provisional; this is a development corpus.','Shear correction is ranking evidence only; it is not a confirmed font-italic classification.','No parameter or acceptance threshold was changed.']};
fs.writeFileSync(outPath,JSON.stringify(report));console.log(JSON.stringify({execution:report.execution,outPath}));
