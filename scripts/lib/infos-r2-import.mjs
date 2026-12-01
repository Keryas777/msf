// Import contract for completed private R2 Info campaigns, WITHOUT Scopely GETs.
// All field names used by current static pages remain unchanged.
import {keyOf} from "./roster-r2-import.mjs";
const FP=/^[a-f0-9]{64}$/;
const DAY=/^\d{4}-\d\d-\d\d$/;
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const optionalInts=["stp","charactersCollected","daysInAlliance",
  "charactersAtMaxStarRank","bestArena","latestArena","latestBlitz","blitzWins","wwPoints"];
const optionalKeys=new Set(["rank","rosterShare","level","profileStatus","aid",
  "qualifications",...optionalInts]);
export const INFO_IMPORT_STATE_PATH=".github/infos-r2-import-state.json";
// This legacy GitHub Infos importer owns the LoSP group only. A registered
// guest (even a connected one) has no docs/data/infos_<key>.json legacy input.
// Guests use their separately authorized private service collection instead.
export function publishedInfosAlliances(registry){
  if(!Array.isArray(registry))throw Error("Invalid Infos alliance registry");
  const scoped=registry.filter(a=>a&&a.active!==false&&a.group==="losp");
  if(!scoped.length||scoped.some(a=>typeof a.key!=="string"||!a.key))
    throw Error("No valid published LoSP Infos alliances");
  return scoped;
}
export function infoCampaign(day,period){
  if(!DAY.test(day)||new Date(day+"T00:00:00Z").toISOString().slice(0,10)!==day||
     !["am","pm"].includes(period))throw Error("Invalid infos campaign");
  return day+"-"+period;
}
export function validateInfoSnapshot(snapshot,fp,campaign,alliance,now=Date.now()){
  if(!FP.test(fp)||!object(snapshot)||snapshot.version!==1||
     snapshot.kind!=="alliance-infos-campaign"||
     snapshot.allianceFingerprint!==fp||snapshot.campaign!==campaign||
     typeof snapshot.allianceName!=="string"||!snapshot.allianceName.trim()||
     !Array.isArray(snapshot.rows)||snapshot.rows.length<1||
     snapshot.rows.length>100)throw Error("Invalid infos campaign receipt");
  const day=campaign.slice(0,10),period=campaign.slice(11);
  const start=Date.parse(day+(period==="am"?"T02:00:00Z":"T14:00:00Z"));
  const end=start+2*3600000;
  const captured=Date.parse(snapshot.capturedAt||"");
  // Distinguish private receipt timing failures without exposing player data.
  // Preserve the exact acceptance window and fail-closed behavior.
  if(!Number.isFinite(captured))throw Error("Invalid infos capturedAt");
  if(captured<start||captured>=end)
    throw Error("Out-of-window infos capturedAt for "+campaign);
  if(captured>now)throw Error("Future infos capturedAt for "+campaign);
  if(!(Date.parse(snapshot.expiresAt||"")>now))
    throw Error("Expired infos receipt for "+campaign);
  const names=new Set();
  return snapshot.rows.map(row=>{
    if(!object(row)||typeof row.name!=="string"||!row.name.trim()||
       row.name.length>140||!keyOf(row.name)||names.has(keyOf(row.name))||
       row.alliance!==snapshot.allianceName||!integer(row.tcp)||
       !integer(row.war_mvp)||typeof row.icon!=="string"||
       typeof row.frame!=="string"||row.icon.length>1000||row.frame.length>1000)
      throw Error("Invalid or duplicate infos member");
    names.add(keyOf(row.name));
    if(Object.keys(row).some(k=>!new Set(["name","alliance","tcp","war_mvp",
      "icon","frame",...optionalKeys]).has(k)))
      throw Error("Unexpected infos property");
    for(const k of optionalInts)if(k in row&&!integer(row[k]))
      throw Error("Invalid infos numeric field "+k);
    if("rosterShare" in row&&typeof row.rosterShare!=="boolean")
      throw Error("Invalid rosterShare");
    if("rank" in row&&!["leader","captain","member"].includes(row.rank))
      throw Error("Invalid rank");
    if("profileStatus" in row&&row.profileStatus!=="unavailable")
      throw Error("Invalid profile status");
    if("aid" in row&&!(typeof row.aid==="string"&&row.aid.length<=256)&&!integer(row.aid))
      throw Error("Invalid aid");
    if("level" in row&&(!object(row.level)||JSON.stringify(row.level).length>1000))
      throw Error("Invalid level");
    if("qualifications" in row&&(!object(row.qualifications)||
      JSON.stringify(row.qualifications).length>4000))
      throw Error("Invalid qualifications");
    const result={name:row.name,alliance,tcp:row.tcp,
      war_mvp:row.war_mvp,icon:row.icon,frame:row.frame};
    for(const key of optionalKeys)if(Object.hasOwn(row,key))result[key]=row[key];
    return result;
  });
}
export function assertNoAmbiguousPlayers(byAlliance){
  // A complete, same-campaign cohort must never publish one player twice.
  const players=new Map();
  for(const [alliance,rows] of byAlliance){
    for(const row of rows){
      const key=keyOf(row.name),before=players.get(key);
      if(before&&before!==alliance)
        throw Error("Ambiguous membership in complete Info cohort");
      players.set(key,alliance);
    }
  }
}

export function completeInfoCohort(byAlliance,expectedKeys){
  if(!(byAlliance instanceof Map)||!Array.isArray(expectedKeys)||
     !expectedKeys.length||new Set(expectedKeys).size!==expectedKeys.length||
     expectedKeys.some(key=>typeof key!=="string"||!key))
    throw Error("Invalid complete Info cohort");
  const missing=expectedKeys.filter(key=>!byAlliance.has(key));
  if(missing.length)return {status:"incomplete",missing};
  const current=new Map(expectedKeys.map(key=>{
    const rows=byAlliance.get(key);
    if(!Array.isArray(rows))throw Error("Invalid complete Info cohort rows");
    return [key,rows];
  }));
  assertNoAmbiguousPlayers(current);
  return {status:"complete",byAlliance:current};
}

export function currentPlayerDirectory(byAlliance,expectedKeys){
  const cohort=completeInfoCohort(byAlliance,expectedKeys);
  if(cohort.status!=="complete")return cohort;
  const players=[];
  for(const [alliance,rows] of cohort.byAlliance)
    for(const row of rows)players.push({player:row.name,alliance:row.alliance||alliance});
  return {status:"complete",players};
}
