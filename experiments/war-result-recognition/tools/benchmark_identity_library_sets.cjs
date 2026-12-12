// Supervised query benchmark; no query masks or font data are written to report.
"use strict";
const fs = require("node:fs");
require("../../../docs/war-results-identity-engine.js");
const {createGlyphLibrary,describeGlyphLayout} = globalThis.WarResultsIdentityEngine;
function evaluate(id,packs,queries) {
  const started=Date.now();
  const library=createGlyphLibrary(packs);
  const hypothesesOnly=queries.every(q=>Array.isArray(q.hypotheses)&&q.hypotheses.length&&q.hypotheses.every(h=>typeof h==="string"&&h));
  if(hypothesesOnly){
    let top1Compatible=0,top5Compatible=0,proposals=0,compatibleProposals=0;
    const rows=[];
    for(const q of queries){
      const result=library.match(q,{strategy:"tolerant-shape"});
      top1Compatible+=Number(q.hypotheses.includes(result.candidates[0]?.text));
      top5Compatible+=Number(result.candidates.some(c=>q.hypotheses.includes(c.text)));
      proposals+=Number(result.text!==null);
      compatibleProposals+=Number(q.hypotheses.includes(result.text));
      rows.push({rank:q.rank,category:q.category,hypotheses:q.hypotheses,
        candidates:result.candidates.map(c=>({text:c.text,font:c.font,score:c.score})),
        proposal:result.text,layout:q.layout?describeGlyphLayout(q.layout.bounds,q.layout.anchors):null});
    }
    return {id,references:library.referenceCount,queries:queries.length,visualHypothesesOnly:true,
      top1Compatible,top5Compatible,proposals,compatibleProposals,rows,durationMs:Date.now()-started};
  }
  const out={id,references:library.referenceCount,queries:queries.length,top1:0,top5:0,correct:0,wrong:0,abstentions:0,wins:{}};
  for(const q of queries) {
    if(typeof q.text!=="string"||!q.text)throw new TypeError("Missing visual query label");
    const result=library.match(q,{strategy:"tolerant-shape"});
    const best=result.candidates[0];
    out.top1+=Number(best?.text===q.text);
    out.top5+=Number(result.candidates.some(c=>c.text===q.text));
    if(result.text===null)out.abstentions++;
    else if(result.text===q.text)out.correct++;
    else out.wrong++;
    if(best?.text===q.text)out.wins[best.font]=(out.wins[best.font]??0)+1;
  }
  return {...out,durationMs:Date.now()-started};
}
function run(config,queries,load) {
  if(!Array.isArray(config)||!Array.isArray(queries)||!queries.length)throw new TypeError("Invalid benchmark input");
  return config.map(s=>{
    if(typeof s.id!=="string"||!s.id||!Array.isArray(s.sources)||!s.sources.length)throw new TypeError("Invalid library set");
    const packs=s.sources.flatMap(source=>{
      const all=load(source.path);
      if(!Array.isArray(all))throw new TypeError("Invalid pack file");
      return all.filter(p=>p.references.length&&(!source.fonts||source.fonts.includes(p.metadata?.font)));
    });
    if(!packs.length)throw new Error("Empty library set");
    return evaluate(s.id,packs,queries);
  });
}
module.exports={evaluate,run};
if(require.main===module){
  const [queryPath,configPath]=process.argv.slice(2);
  if(!queryPath||!configPath)throw new Error("Usage: node benchmark_identity_library_sets.cjs /private/queries.json /private/sets.json");
  const load=path=>JSON.parse(fs.readFileSync(path,"utf8"));
  console.log(JSON.stringify({strategy:"tolerant-shape",minScore:0.90,minMargin:0.04,supervised:true,results:run(load(configPath),load(queryPath),load)},null,2));
}
