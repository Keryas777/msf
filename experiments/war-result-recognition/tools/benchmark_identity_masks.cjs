// Private real-crop benchmark. Input JSON generated locally from screenshots.
// No images, masks, or visual labels are written to the report.
"use strict";
const fs=require("node:fs");
require("../../../docs/war-results-identity-engine.js");
const {prepareIdentityMask} = globalThis.WarResultsIdentityEngine;
function evaluate(crop){
  const {rank,width,height,rgba}=crop;
  if(!Array.isArray(rgba)||rgba.length!==width*height*4||!rgba.every(v=>Number.isInteger(v)&&v>=0&&v<=255))throw new Error("Invalid crop RGBA");
  const image={width,height,data:Uint8ClampedArray.from(rgba)};
  const baseline=prepareIdentityMask(image);
  const local=prepareIdentityMask(image,{maskStrategy:"local-background",confirmBlankMargins:true});
  let added=0,removed=0,oldRight=0,newRight=0,oldBottom=0,newBottom=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=y*width+x,a=baseline.mask[p],b=local.mask[p];
    if(b&&!a)added++;
    if(a&&!b)removed++;
    if(x>=width-32){oldRight+=a;newRight+=b;}
    if(y>=height-5){oldBottom+=a;newBottom+=b;}
  }
  return {rank,old:baseline.diagnostics.foreground,new:local.diagnostics.foreground,added,removed,
    oldRight,newRight,oldBottom,newBottom,threshold:local.diagnostics.threshold,
    warnings:local.diagnostics.warnings};
}
module.exports={evaluate};
if(require.main===module){
  if(!process.argv[2])throw new Error("Usage: node benchmark_identity_masks.cjs /private/crops.json");
  const crops=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
  console.log(JSON.stringify(crops.map(evaluate),null,2));
}
