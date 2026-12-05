#!/usr/bin/env node
// Import the newest complete AM, PM or reward Info receipt into infos_*.json.
// Runs ONLY in GitHub Actions with R2 read credentials. Never calls Scopely.
import fs from "node:fs/promises";
import {createPrivateR2Reader} from "./lib/private-r2-read.mjs";
import {readMapping} from "./lib/alliance-r2-history.mjs";
import {newestInfoReceipt,INFO_IMPORT_STATE_PATH,
  publishedInfosAlliances} from "./lib/infos-r2-import.mjs";
import {MEMBER_FRESHNESS_PATH,readMemberFreshness,
  updateAllianceFreshness} from "./lib/member-data-freshness.mjs";

async function json(path){return JSON.parse(await fs.readFile(path,"utf8"));}
const day=process.env.INPUT_DAY||new Date().toISOString().slice(0,10);
const requestedPeriod=process.env.INPUT_PERIOD&&process.env.INPUT_PERIOD!=="auto"
  ?process.env.INPUT_PERIOD:null;
const args=process.argv.slice(2);
const write=args.includes("--write");
if(args.some(a=>a!=="--write"))
  throw Error("Only --write is supported");
// The existing per-alliance Infos files and GitHub mapping belong to LoSP.
// Do not require guest entries that merely exist in the shared UI registry.
const registry=publishedInfosAlliances(await json("docs/data/alliances.json"));
const mapping=readMapping(process.env.LOSP_R2_ALLIANCE_MAP_JSON||"",registry);
let state={version:1,alliances:{}};
try{state=await json(INFO_IMPORT_STATE_PATH);}
catch(e){if(e.code!=="ENOENT")throw e;}
if(state.version!==1||!state.alliances||Array.isArray(state.alliances)||
   typeof state.alliances!=="object")
  throw Error("Invalid infos import checkpoint");
const r2=createPrivateR2Reader();
const updates=new Map();
let freshness=await readMemberFreshness();
function savedTimestamp(value){
  if(value&&typeof value==="object"&&typeof value.capturedAt==="string")
    return Date.parse(value.capturedAt);
  if(typeof value!=="string")return NaN;
  const m=/^(\d{4}-\d{2}-\d{2})-(am|pm|reward)$/.exec(value);
  return m?Date.parse(m[1]+(m[2]==="am"?"T02:00:00Z":
    m[2]==="pm"?"T14:00:00Z":"T16:01:00Z")):NaN;
}
for(const alliance of registry){
  const path="docs/data/infos_"+alliance.key+".json";
  const previous=await json(path);
  if(!Array.isArray(previous))throw Error("Invalid previous Infos "+path);
  const selected=await newestInfoReceipt(r2,mapping[alliance.key],
    alliance.name,day,requestedPeriod);
  if(!selected){
    console.log(alliance.key+": no valid complete Info receipt in the R2 retention window; keeping previous");
    continue;
  }
  if(Date.parse(selected.capturedAt)<=savedTimestamp(state.alliances[alliance.key])){
    console.log(alliance.key+": latest source already imported ("+selected.capturedAt+")");
    continue;
  }
  updates.set(alliance.key,selected);
  console.log(alliance.key+": "+selected.rows.length+" members from "+
    selected.campaign+" captured "+selected.capturedAt);
}
if(!updates.size){
  console.log("No new verified member-info snapshots");
  process.exit(0);
}
if(!write){
  console.log("Dry run: "+updates.size+" alliances validated; no write");
  process.exit(0);
}
for(const [key,selected] of updates){
  await fs.writeFile("docs/data/infos_"+key+".json",
    JSON.stringify(selected.rows,null,2)+"\n","utf8");
  state.alliances[key]={campaign:selected.campaign,capturedAt:selected.capturedAt};
  freshness=updateAllianceFreshness(freshness,key,{
    infosCapturedAt:selected.capturedAt,compositionCapturedAt:selected.capturedAt
  });
}
await fs.writeFile(MEMBER_FRESHNESS_PATH,JSON.stringify(freshness,null,2)+"\n");
await fs.mkdir(".github",{recursive:true});
await fs.writeFile(INFO_IMPORT_STATE_PATH,JSON.stringify(state,null,2)+"\n");
console.log("Published infos snapshots: "+updates.size+" / "+registry.length+
  " (merged infos + joueurs by existing merge-infos.mjs)");
