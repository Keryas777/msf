"use strict";
// Private visual comparison. Font files and rendered references stay local.
const fs=require("node:fs"),path=require("node:path");
const docs=path.resolve(__dirname,"../../../docs");
require(path.join(docs,"war-results-identity-historical-visual.js"));
require(path.join(docs,"war-results-identity-multifont.js"));
const visual=globalThis.WarResultsIdentityHistoricalVisual,multi=globalThis.WarResultsIdentityMultifont;
const [jobsPath,nativePath,outlinePath,out]=process.argv.slice(2);
const jobs=JSON.parse(fs.readFileSync(jobsPath)),native=JSON.parse(fs.readFileSync(nativePath))
  .filter(p=>p.references[0]?.font?.startsWith("Ultimus-")).slice(0,3);
const extra=JSON.parse(fs.readFileSync(outlinePath)).slice(0,3);
if(native.length!==3||extra.length!==3)throw Error("Expected three native and three complementary faces");
async function run(){
 const rows=[];
 for(const job of jobs){
   const obs=visual.foreground({...job,data:Uint8Array.from(job.data)}),methods={};
   for(const [name,packs,policy,nativeCount] of [
     ["single",native.slice(0,1),"all-native",1],["native",native,"all-native",3],
     ["complementary",[...native,...extra],"all-fonts",3],["progressive",[...native,...extra],"progressive",3]]){
     const t=performance.now();
     const result=await multi.rank(obs,job.texts,packs,{policy,nativeCount,budget:48});
     methods[name]={...result,milliseconds:Math.round(performance.now()-t)};
   }
   rows.push({rank:job.rank,methods});
 }
 fs.writeFileSync(out,JSON.stringify({rows,peakRssKiB:process.resourceUsage().maxRSS}),{mode:0o600,flag:"wx"});
}
run().catch(e=>{console.error(e);process.exitCode=1;});
