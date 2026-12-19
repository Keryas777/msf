// Shared LoSP and Maddoxx event calendar. This is the canonical implementation.
export const CALENDAR_VERSION=1;
const GAME_GROUPS=[
  {key:"phases",label:"Phases",icon:"📋"},
  {key:"command",label:"Poste de commandement",icon:"🛡️"},
  {key:"events",label:"Événements",icon:"⚔️"}
];
const NON_EVENT_TYPES=new Set(["raid","raidSeason","warSeason","strikePass","battlePass","blitz","donation","info"]);
const MAX_TEMPORARY_CAMPAIGN_DAYS=35;
const ONBOARDING_MILESTONES=new Set([
  "first s.t.r.i.k.e.","second s.t.r.i.k.e.","third s.t.r.i.k.e.","s.t.r.i.k.e. back",
  "s.t.r.i.k.e. : premier assaut","deuxieme s.t.r.i.k.e.","s.t.r.i.k.e. : troisieme assaut","coup du s.t.r.i.k.e."
]);
export const strip=value=>String(value??"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim();
export const cleanImage=url=>typeof url==="string"&&/^https:\/\/assets\.marvelstrikeforce\.com\/(?:key_art|imgs)\/[\w.%-]+\.(?:png|jpg|jpeg|webp)$/i.test(url)?url:"";
export const eventNameKey=value=>strip(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .replace(/[’‘]/g,"'").toLocaleLowerCase("fr");
const commandNameKey=value=>strip(value).toLocaleLowerCase("en");
export const category=(event,time)=>event.startTime*1000>time?"future":event.endTime*1000<=time?"past":"current";
export const secondary=event=>Array.isArray(event.locationHints)&&(event.locationHints.includes("lohub_feeder")||event.locationHints.includes("mercy_orb"));
const hintsOf=event=>Array.isArray(event?.locationHints)?event.locationHints.filter(hint=>typeof hint==="string"):[];
function passFeederIds(events){
  const names=(Array.isArray(events)?events:[]).filter(event=>["battlePass","strikePass"].includes(event?.type))
    .map(event=>strip(event?.name)).filter(Boolean);
  return new Set((Array.isArray(events)?events:[]).filter(event=>hintsOf(event).includes("lohub_feeder")&&
    names.some(name=>strip(event?.name).startsWith(name))).map(event=>String(event.id)));
}

export function isCalendarEvent(event){
  if(!event||typeof event!=="object"||NON_EVENT_TYPES.has(event.type))return false;
  if(event.type==="episodic")return event.episodic?.type==="eventCampaign";
  if(event.type==="pickYourPoison")return true;
  if(event.type!=="milestone")return false;
  const name=eventNameKey(event.name);
  if(ONBOARDING_MILESTONES.has(name))return false;
  return !/(?:battle\s*pass|strike\s*pass|s\.t\.r\.i\.k\.e\.\s*pass)/i.test(event.name||"");
}
export function calendarTierKey(event){
  const family=eventNameKey(event.name).replace(/\s*:\s*[ivxlcdm]+$/i,"");
  return [event.type,event.startTime,event.endTime,eventNameKey(event.subName),family].join("|");
}
export function isTierCollection(event,events){
  if(event.type!=="milestone")return false;
  const key=calendarTierKey(event),family=events.filter(other=>other.type==="milestone"&&calendarTierKey(other)===key);
  return family.length>=3&&family.some(other=>/:\s*[ivxlcdm]+$/i.test(strip(other.name)));
}
export function isLegacyTrial(event){
  const brackets=event.pickYourPoison?.brackets;
  if(Array.isArray(brackets)&&brackets.length>1)return true;
  const image=cleanImage(event.cardArt).split("/").pop()||"";
  return /(?:^Scourge_|_Scourge_)/i.test(image)&&!/Breaker/i.test(image);
}
export function calendarGroup(event,events){
  const hints=hintsOf(event);
  if(event.type==="milestone"){
    const name=eventNameKey(event.name);
    if(ONBOARDING_MILESTONES.has(name)||/(?:battle\s*pass|strike\s*pass|s\.t\.r\.i\.k\.e\.\s*pass)/i.test(event.name||""))return null;
    if(hints.includes("lohub_wrapper"))return "command";
    if(hints.includes("lohub_feeder"))return null;
    if(hints.length||!strip(event.name)||isTierCollection(event,events))return null;
    return cleanImage(event.cardArt)&&cleanImage(event.popupArt)?"phases":null;
  }
  if(event.type==="pickYourPoison")return cleanImage(event.cardArt)&&!isLegacyTrial(event)?"events":null;
  if(event.type==="episodic"&&event.episodic?.type==="eventCampaign"&&
    Array.isArray(event.episodic.ids)&&event.episodic.ids.length&&
    event.endTime-event.startTime<=MAX_TEMPORARY_CAMPAIGN_DAYS*86400&&strip(event.name))return "events";
  return null;
}
export function collapseCurrentEvents(items){
  const tierKeys=new Set(items.filter(event=>event.type==="milestone"&&!secondary(event)&&
    /:\s*[ivxlcdm]+$/i.test(strip(event.name))).map(calendarTierKey));
  const groups=new Map();
  for(const event of items){
    let kind="",key="id:"+event.id;
    if(event.type==="milestone"&&!secondary(event)&&tierKeys.has(calendarTierKey(event))){kind="tiers";key="tiers:"+calendarTierKey(event);}
    else if(event.type==="episodic"&&Array.isArray(event.episodic?.ids)&&event.episodic.ids.length){
      kind="editions";key="campaign:"+JSON.stringify([eventNameKey(event.name),eventNameKey(event.subName),event.episodic.type,[...event.episodic.ids].sort()]);
    }
    let group=groups.get(key);
    if(!group){groups.set(key,{event,kind,variants:[event]});continue;}
    group.variants.push(event);
    if((kind==="tiers"&&!/:\s*[ivxlcdm]+$/i.test(strip(event.name)))||
      (kind==="editions"&&event.startTime>group.event.startTime))group.event=event;
  }
  return [...groups.values()].map(group=>group.variants.length>1?
    {...group.event,calendarVariantKind:group.kind,calendarVariants:group.variants}:group.event);
}
function validSnapshot(data){
  return Array.isArray(data?.events)&&data.events.length>0&&data.events.length<=1000&&
    new Set(data.events.map(event=>event?.id)).size===data.events.length&&
    data.events.every(event=>event&&typeof event.id==="string"&&Number.isFinite(event.startTime)&&
      Number.isFinite(event.endTime)&&event.endTime>event.startTime&&typeof event.type==="string");
}
function foldedCommandCenterFeederIds(events){
  const list=Array.isArray(events)?events:[],folded=new Set();
  for(const wrapper of list.filter(event=>hintsOf(event).includes("lohub_wrapper"))){
    const name=commandNameKey(wrapper.name),start=Number(wrapper.startTime),end=Number(wrapper.endTime);
    if(!name||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
    for(const feeder of list){
      if(!hintsOf(feeder).includes("lohub_feeder")||String(feeder.id)===String(wrapper.id)||commandNameKey(feeder.name)!==name)continue;
      const feederStart=Number(feeder.startTime),feederEnd=Number(feeder.endTime);
      if(Number.isFinite(feederStart)&&Number.isFinite(feederEnd)&&feederEnd>feederStart&&
        feederStart>=start-3600&&feederEnd<=end+3600)folded.add(String(feeder.id));
    }
  }
  return folded;
}
const ID=/^[a-f0-9]{24}$/;
const DAY=86400000;
const stamp=value=>typeof value==="string"?Date.parse(value):NaN;

// A complete empty response is valid. Missing, stale, malformed and partial
// responses remain distinct from an authoritative list of zero IDs.
export function readEventEligibility(value,{now=Date.now(),catalogUpdatedAt=null,catalogIds=null,personal=false}={}){
  const unavailable=reason=>({status:"unavailable",reason,ids:null,observedAt:null});
  if(!value)return unavailable("missing");
  if(value.version!==1||value.source!=="scopely-player-events"||
    value.scope!=="player-events"||value.status!=="complete")return unavailable("invalid-or-incomplete");
  const observed=stamp(value.observedAt);
  if(!Number.isFinite(observed)||observed>now+300000)return unavailable("invalid-date");
  if(now-observed>(personal?15*60000:48*3600000))return unavailable("stale");
  if(!personal&&(!Number.isFinite(stamp(catalogUpdatedAt))||
    value.catalogUpdatedAt!==catalogUpdatedAt||Math.abs(observed-stamp(catalogUpdatedAt))>10*60000))
    return unavailable("catalog-mismatch");
  const ids=value.eligibleEventIds;
  if(!Array.isArray(ids)||ids.length>1000||ids.some(id=>typeof id!=="string"||!ID.test(id)||
    (catalogIds&&!catalogIds.has(id)))||new Set(ids).size!==ids.length)return unavailable("invalid-ids");
  return {status:"complete",ids:new Set(ids),observedAt:observed,validUntil:observed+(personal?15*60000:48*3600000)};
}
export function personalEventEligibility(response,now=Date.now()){
  const upstream=response?.upstream,rows=response?.data;
  if(response?.status!=="ok"||response.resource!=="events"||!Array.isArray(rows)||
    upstream?.totalVerified!==true||!Number.isSafeInteger(upstream.total)||
    upstream.total!==rows.length||!Number.isSafeInteger(upstream.pages)||upstream.pages<1||
    rows.some(row=>typeof row?.id!=="string"||!ID.test(row.id))||
    new Set(rows.map(row=>row.id)).size!==rows.length)return readEventEligibility(null,{now});
  return readEventEligibility({version:1,source:"scopely-player-events",scope:"player-events",
    status:"complete",observedAt:response.retrievedAt,eligibleEventIds:rows.map(row=>row.id)},
    {now,personal:true});
}
export function installCalendarSnapshot(data,now=Date.now()){
  if(!validSnapshot(data))throw new Error("Catalogue d’événements LoSP invalide");
  const allIds=new Set(data.events.map(event=>event.id));
  const eligibility=readEventEligibility(data.eventEligibility,
    {now,catalogUpdatedAt:data.updatedAt,catalogIds:allIds});
  return {events:data.events,eligibility,eligibleEventIds:eligibility.ids,
    updatedAt:data.updatedAt||null,pages:data.pages??null,localizationStatus:data.localizationStatus||null};
}
export function eventEligibilityStatus(event,context,now){
  if(context?.status!=="complete"||!(context.ids instanceof Set)||(Number.isFinite(context.validUntil)&&now>context.validUntil))return "unavailable";
  if(context.ids.has(event.id))return "eligible";
  // A future event, or one that started after the observation, cannot be
  // excluded by its absence from an earlier personal response.
  if(event.startTime*1000>context.observedAt||event.startTime*1000>now||
    event.endTime*1000<=context.observedAt)return "undetermined";
  return "ineligible";
}
export function objectiveParent(event,events,allowed=null,groups=null){
  const groupOf=item=>groups?groups.get(item):calendarGroup(item,events);
  const group=groupOf(event);
  if(group==="phases"||group==="command")return !allowed||allowed.has(event.id)?event:null;
  if(event.type!=="milestone"||!hintsOf(event).includes("lohub_feeder"))return null;
  return events.find(candidate=>{
    const group=groupOf(candidate);
    return (group==="phases"||group==="command")&&(!allowed||allowed.has(candidate.id))&&
      eventNameKey(candidate.name)===eventNameKey(event.name)&&
      candidate.startTime<event.endTime&&candidate.endTime>event.startTime;
  })||null;
}
export function objectiveGroup(event,events,allowed=null,groups=null){
  const parent=objectiveParent(event,events,allowed,groups);
  return parent?calendarGroup(parent,events):null;
}
const finite=value=>typeof value==="number"&&Number.isFinite(value)&&value>=0;
export function playerCompletion(event){
  const milestones=[event?.milestone,event?.[event?.type],event?.blitz,event?.pickYourPoison].filter(item=>item&&typeof item==="object");
  const brackets=[...(Array.isArray(event?.brackets)?event.brackets:[]),...milestones.flatMap(item=>Array.isArray(item.brackets)?item.brackets:[])];
  const progress=brackets.map(bracket=>bracket?.objective?.progress||bracket?.objective?.contribution)
    .find(value=>value&&typeof value==="object")||null;
  const hasClaims=Array.isArray(progress?.claimableTiers)||Array.isArray(progress?.claimableTiersPremium);
  if((progress?.claimableTiers||[]).length||(progress?.claimableTiersPremium||[]).length)return false;
  let completed=null;
  if(finite(progress?.points)&&finite(progress?.goal)&&progress.goal>0)completed=progress.points>=progress.goal;
  else if(finite(progress?.goalTier)&&finite(progress?.completedTier))completed=progress.completedTier+(finite(progress?.completionOffset)?progress.completionOffset:0)>=progress.goalTier;
  const lines=Array.isArray(event?.milestone?.scoring?.cappedScorings)?event.milestone.scoring.cappedScorings:
    Array.isArray(event?.[event?.type]?.scoring?.cappedScorings)?event[event.type].scoring.cappedScorings:[];
  if(lines.length){
    const lineStates=lines.map(line=>finite(line?.cap)&&line.cap>0&&finite(line?.soFar)?line.soFar>=line.cap:null);
    if(lineStates.every(value=>value===true))completed=true;
    else if(lineStates.some(value=>value===false))completed=false;
    else if(lineStates.some(value=>value===null)&&completed!==false)completed=null;
  }
  return completed===true&&hasClaims?true:completed===false?false:null;
}
export function selectCalendar({catalog,eligibility,now=Date.now(),mode="current",informative=true}={}){
  const list=(Array.isArray(catalog)?catalog:[]).filter(isCalendarEvent);
  const folded=foldedCommandCenterFeederIds(list);
  const classifications=new Map(list.map(event=>[event,calendarGroup(event,list)]));
  const groupOf=event=>classifications.get(event)||calendarGroup(event,list);
  const allowed=new Set(list.filter(event=>eventEligibilityStatus(event,eligibility,now)==="eligible").map(event=>event.id));
  const matches=event=>{
    const status=category(event,now);
    return mode==="all"||(mode==="current"&&status==="current")||
      (mode==="upcoming"&&status==="future")||(mode==="past"&&status==="past");
  };
  const selected=list.filter(event=>{
    const status=eventEligibilityStatus(event,eligibility,now);
    return matches(event)&&!folded.has(String(event.id))&&groupOf(event)&&
      (status==="eligible"||(informative&&status==="undetermined"&&category(event,now)==="future"));
  });
  // Classification and relationship checks always see the full catalogue.
  // Collapse only selected rows, so no excluded variant can be reintroduced.
  const cards=collapseCurrentEvents(selected).map(event=>({...event,calendarStatus:category(event,now),
    calendarEligibility:eventEligibilityStatus(event,eligibility,now),completed:playerCompletion(event)}));
  const rank=event=>GAME_GROUPS.findIndex(group=>group.key===groupOf(event));
  const title=event=>strip(event.name)||"Événement sans titre";
  cards.sort((a,b)=>{
    const groupOrder=rank(a)-rank(b);if(groupOrder)return groupOrder;
    const completedOrder=Number(a.completed===true)-Number(b.completed===true);if(completedOrder)return completedOrder;
    if(calendarGroup(a,list)==="events"){
      const byName=title(a).localeCompare(title(b),"fr",{sensitivity:"base"});if(byName)return byName;
    }
    const timeA=a.calendarStatus==="future"?a.startTime*1000-now:a.endTime*1000-now;
    const timeB=b.calendarStatus==="future"?b.startTime*1000-now:b.endTime*1000-now;
    return timeA-timeB||title(a).localeCompare(title(b),"fr");
  });
  const objectiveEvents=list.filter(event=>matches(event)&&allowed.has(event.id)&&
    objectiveGroup(event,list,allowed,classifications));
  return {groups:Object.fromEntries(GAME_GROUPS.map(group=>[group.key,cards.filter(event=>calendarGroup(event,list)===group.key)])),
    objectiveEvents,allowed,eligibilityStatus:eligibility?.status||"unavailable"};
}
// Compatibility entry point for callers that already supply a validated context.
export function currentCalendarGroups(events,eligibility,now=Date.now(),filter="current"){
  return selectCalendar({catalog:events,eligibility,now,mode:filter}).groups;
}
export function mergeCalendarEvent(catalogEvent,personalEvent){
  if(!personalEvent)return catalogEvent;
  const merge=(catalog,personal)=>{
    if(!catalog||typeof catalog!=="object"||Array.isArray(catalog)||!personal||typeof personal!=="object"||Array.isArray(personal))return personal??catalog;
    const result={...catalog};
    for(const [key,value] of Object.entries(personal)){
      if(value&&typeof value==="object"&&!Array.isArray(value)&&catalog[key]&&typeof catalog[key]==="object"&&!Array.isArray(catalog[key]))result[key]=merge(catalog[key],value);
      else result[key]=value;
    }
    return result;
  };
  const result=merge(catalogEvent,personalEvent);
  // Calendar membership and presentation metadata remain owned by the LoSP
  // snapshot. Personal responses only enrich progress, scoring, and rewards.
  for(const key of ["id","name","type","startTime","endTime","subName","cardArt","popupArt","hubArt","icon","locationHints"])
    if(Object.hasOwn(catalogEvent,key))result[key]=catalogEvent[key];
  if(catalogEvent.episodic&&result.episodic&&typeof catalogEvent.episodic==="object"&&typeof result.episodic==="object"){
    result.episodic={...result.episodic};
    for(const key of ["type","ids"])if(catalogEvent.episodic[key]!=null)result.episodic[key]=catalogEvent.episodic[key];
  }
  return result;
}
export function enrichCalendarEvents(catalogEvents,personalEvents){
  const personalById=new Map((Array.isArray(personalEvents)?personalEvents:[])
    .filter(event=>event&&event.id!=null).map(event=>[String(event.id),event]));
  return (Array.isArray(catalogEvents)?catalogEvents:[]).map(event=>
    mergeCalendarEvent(event,personalById.get(String(event.id))));
}
export const calendarGroups=GAME_GROUPS;
export const calendarInternals={isCalendarEvent,calendarGroup,collapseCurrentEvents,passFeederIds,playerCompletion,secondary,calendarTierKey,validSnapshot,isLegacyTrial,isTierCollection};
