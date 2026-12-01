#!/usr/bin/env node
// Publish one complete, same-campaign membership view from private R2.
// No Scopely calls; a missing/invalid alliance prevents every public write.
import fs from "node:fs/promises";
import {createPrivateR2Reader} from "./lib/private-r2-read.mjs";
import {readMapping} from "./lib/alliance-r2-history.mjs";
import {GUEST_APPROVAL_KEY} from "./lib/guest-player-directory.mjs";
import {approvedGuestSources} from "./lib/guest-player-directory.mjs";
import {infoCampaign,validateInfoSnapshot,completeInfoCohort,
  currentPlayerDirectory,INFO_IMPORT_STATE_PATH,publishedInfosAlliances}
  from "./lib/infos-r2-import.mjs";

async function json(path){return JSON.parse(await fs.readFile(path,"utf8"));}
async function writeJsonIfChanged(path,value){
  const output=JSON.stringify(value,null,2)+"\n";
  try{if(await fs.readFile(path,"utf8")===output)return false;}
  catch(error){if(error.code!=="ENOENT")throw error;}
  await fs.mkdir(path.slice(0,path.lastIndexOf("/")),{recursive:true});
  await fs.writeFile(path,output,"utf8");
  return true;
}

const day=process.env.INPUT_DAY||new Date().toISOString().slice(0,10);
const period=process.env.INPUT_PERIOD&&process.env.INPUT_PERIOD!=="auto"
  ?process.env.INPUT_PERIOD
  :(new Date().getUTCHours()<12?"am":"pm");
const campaign=infoCampaign(day,period);
const args=process.argv.slice(2);
const write=args.includes("--write");
if(args.some(a=>a!=="--write"))throw Error("Only --write is supported");

const fullRegistry=await json("docs/data/alliances.json");
const lospRegistry=publishedInfosAlliances(fullRegistry);
const mapping=readMapping(process.env.LOSP_R2_ALLIANCE_MAP_JSON||"",lospRegistry);
let state={version:1,alliances:{}};
try{state=await json(INFO_IMPORT_STATE_PATH);}
catch(error){if(error.code!=="ENOENT")throw error;}
if(state.version!==1||!state.alliances||Array.isArray(state.alliances)||
   typeof state.alliances!=="object")
  throw Error("Invalid infos import checkpoint");
let guestState={version:1,alliances:{}};
try{guestState=await json(".github/guest-joueurs-publication-state.json");}
catch(error){if(error.code!=="ENOENT")throw error;}
if(guestState.version!==1||!guestState.alliances||
   Array.isArray(guestState.alliances)||typeof guestState.alliances!=="object")
  throw Error("Invalid guest player publication checkpoint");

const r2=createPrivateR2Reader();
const guestApproval=await r2.getJSON(GUEST_APPROVAL_KEY,200000);
if(!guestApproval)throw Error("Guest approval registry unavailable");
const {approved}=approvedGuestSources(fullRegistry,guestApproval);
const current=new Map();
const guestSnapshots=new Map();
const missing=[];

for(const alliance of lospRegistry){
  const key="roster-batches/v1/"+mapping[alliance.key]+
    "/campaigns/"+campaign+"-infos.json";
  const snapshot=await r2.getJSON(key,200000);
  if(!snapshot){missing.push(alliance.key);continue;}
  const rows=validateInfoSnapshot(snapshot,mapping[alliance.key],campaign,
    alliance.name);
  current.set(alliance.key,rows);
  console.log(alliance.key+": "+rows.length+" verified members");
}

for(const [key,fingerprint] of approved){
  const path="roster-batches/v1/"+fingerprint+
    "/campaigns/"+campaign+"-infos.json";
  const snapshot=await r2.getJSON(path,200000);
  if(!snapshot){missing.push(key);continue;}
  const rows=validateInfoSnapshot(snapshot,fingerprint,campaign,key);
  current.set(key,rows);
  guestSnapshots.set(key,{capturedAt:snapshot.capturedAt,rows});
  console.log(key+": "+rows.length+" verified members");
}

const expected=[...lospRegistry.map(a=>a.key),...approved.keys()];
const cohort=completeInfoCohort(current,expected);
if(missing.length||cohort.status!=="complete"){
  const absent=[...new Set([...missing,...(cohort.missing||[])])];
  console.warn("No publication: incomplete current membership cohort ("+
    (expected.length-absent.length)+"/"+expected.length+")");
  if(absent.length)console.warn("Awaiting complete sources: "+absent.join(", "));
  process.exit(0);
}
// A same-campaign transfer can only be published after all scopes have a
// verified current member list. This prevents stale files from creating a
// duplicate or suppressing a departure.
const directory=currentPlayerDirectory(cohort.byAlliance,expected);
if(directory.status!=="complete")throw Error("Incomplete player directory cohort");
const nextGuestState={version:1,alliances:Object.fromEntries(
  [...guestSnapshots].map(([key,value])=>[key,{capturedAt:value.capturedAt}]))};

if(!write){
  console.log("Dry run: complete same-campaign cohort validated; no write");
  process.exit(0);
}
let changed=0;
for(const alliance of lospRegistry){
  changed+=Number(await writeJsonIfChanged("docs/data/infos_"+
    alliance.key+".json",cohort.byAlliance.get(alliance.key)));
  state.alliances[alliance.key]=campaign;
}
changed+=Number(await writeJsonIfChanged("docs/data/joueurs.json",directory.players));
changed+=Number(await writeJsonIfChanged(INFO_IMPORT_STATE_PATH,state));
changed+=Number(await writeJsonIfChanged(
  ".github/guest-joueurs-publication-state.json",nextGuestState));
console.log("Validated complete membership cohort: "+expected.length+
  " alliances; "+directory.players.length+" players; changed files: "+changed);
