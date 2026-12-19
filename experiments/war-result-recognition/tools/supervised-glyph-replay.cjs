'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const [enginePathArg,queryPathArg,packPathArg,outputPathArg,minScoreArg='0.90',minMarginArg='0.04']=process.argv.slice(2);
if(!enginePathArg||!queryPathArg||!packPathArg||!outputPathArg)
 throw new Error('Usage: node supervised-glyph-replay.cjs ENGINE.js QUERIES.json PACKS.json OUTPUT.json [MIN_SCORE] [MIN_MARGIN]');
const enginePath=path.resolve(enginePathArg),queryPath=path.resolve(queryPathArg),packPath=path.resolve(packPathArg),outputPath=path.resolve(outputPathArg);
const engineSource=fs.readFileSync(enginePath);
const engineBlob=crypto.createHash('sha1').update('blob '+engineSource.length+'\0').update(engineSource).digest('hex');
require(enginePath);
const engine=globalThis.WarResultsIdentityEngine;
if(!engine||typeof engine.createGlyphLibrary!=='function')throw new Error('Engine does not expose createGlyphLibrary');
const minScore=Number(minScoreArg),minMargin=Number(minMarginArg);
if(!Number.isFinite(minScore)||!Number.isFinite(minMargin))throw new Error('Thresholds must be finite');
const queries=JSON.parse(fs.readFileSync(queryPath,'utf8'));
const packs=JSON.parse(fs.readFileSync(packPath,'utf8'));
const sets=[
 {id:'ultimus-only',packs:packs.filter(p=>p.id.startsWith('Ultimus-'))},
 {id:'all-provided-packs',packs}
];
const started=performance.now();
const results=sets.map(set=>{
 const library=engine.createGlyphLibrary(set.packs);
 const summary={queries:queries.length,top1:0,top5:0,correct:0,wrong:0,abstentions:0,rankedBelow5:0,rankHistogram:{}};
 const rows=[];
 for(let index=0;index<queries.length;index++){
  const q=queries[index];
  if(typeof q.text!=='string'||Array.from(q.text).length!==1)throw new Error('Expected one provisional visual scalar at query '+index);
  if(!Number.isInteger(q.width)||!Number.isInteger(q.height)||!Array.isArray(q.mask)||q.mask.length!==q.width*q.height)
   throw new Error('Malformed query mask at query '+index);
  const match=library.match({width:q.width,height:q.height,mask:Uint8Array.from(q.mask)},
   {strategy:'tolerant-shape',minScore,minMargin});
  const candidates=(match.candidates||[]).map(c=>({text:c.text,font:c.font,pack:c.pack,score:c.score}));
  const rank=candidates.findIndex(c=>c.text===q.text)+1;
  const top1=candidates[0]||null;
  summary.top1+=Number(top1?.text===q.text);
  summary.top5+=Number(candidates.slice(0,5).some(c=>c.text===q.text));
  summary.rankedBelow5+=Number(rank===0||rank>5);
  if(rank>0)summary.rankHistogram[String(rank)]=(summary.rankHistogram[String(rank)]||0)+1;
  if(match.text===null)summary.abstentions++;
  else if(match.text===q.text)summary.correct++;
  else summary.wrong++;
  rows.push({rank:q.rank,index:q.index,label:q.text,match:{text:match.text,reason:match.reason},
   expectedRank:rank||null,top1,top5:candidates.slice(0,5),diagnostics:match.diagnostics});
 }
 return {id:set.id,referenceCount:library.referenceCount,summary,rows,cache:library.matchCacheStats?.()??null};
});
const out={kind:'private-supervised-glyph-engine-replay-v1',unicodeVerified:false,
 engineBlob,enginePath:enginePathArg,parameters:{strategy:'tolerant-shape',minScore,minMargin},
 queryCount:queries.length,querySourceSha256:crypto.createHash('sha256').update(fs.readFileSync(queryPath)).digest('hex'),
 packsSha256:crypto.createHash('sha256').update(fs.readFileSync(packPath)).digest('hex'),
 durationMs:performance.now()-started,maxRSSKiB:process.resourceUsage().maxRSS,results,
 limitations:['Queries use rank-specific supervised segmentation and visual labels; this is not automatic recognition or independent validation.',
 'The same source occurrence is used to prepare a query only; it is not also a member of the SDF reference atlas.',
 'Scores are similarities, not probabilities.']};
fs.writeFileSync(outputPath,JSON.stringify(out));
console.log(JSON.stringify({kind:out.kind,engineBlob,queryCount:out.queryCount,durationMs:out.durationMs,maxRSSKiB:out.maxRSSKiB,
 results:results.map(r=>({id:r.id,referenceCount:r.referenceCount,summary:r.summary})),outputPath}));
