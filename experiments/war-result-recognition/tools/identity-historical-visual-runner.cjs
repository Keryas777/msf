"use strict";
// Private input only. Never write reference packs or text to repository files.
const fs=require("node:fs");
const path=require("node:path");
require(path.resolve(__dirname,"../../../docs/war-results-identity-historical-visual.js"));
const visual=globalThis.WarResultsIdentityHistoricalVisual;
const packs=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const jobs=JSON.parse(fs.readFileSync(process.argv[3],"utf8"));
/* Filtering to the three historically compared faces happens in rank via the supplied packs. */
const selected=packs.flatMap(p=>{
  const refs=p.references.filter(r=>r.font?.startsWith("Ultimus-"));
  if(!refs.length)return [];
  return [{id:refs[0].font,map:new Map(refs.map(r=>[r.text,r])),cache:new Map()}];
});
const rows=[];
for(const job of jobs){
  const start=performance.now();
  const obs=visual.foreground({...job,data:Uint8Array.from(job.data)});
  const scores=visual.rank(obs,job.texts,selected.map(f=>({id:f.id,references:[...f.map.values()]})));
  rows.push({rank:job.rank,scores,milliseconds:Math.round(performance.now()-start)});
  // Release per-job observations; font caches contain only bounded native glyphs.
}
process.stdout.write(JSON.stringify({rows,peakRssKiB:process.resourceUsage().maxRSS}));
