import {parseRosterImportState, ROSTER_IMPORT_STATE_PATH} from "./roster-r2-publish-state.mjs";

const FRESH="docs/data/member-data-freshness.json";
const DD="docs/data/dd-first-clears.json";
const META="docs/data/rosters-meta.json";
const AGG="docs/data/rosters.json";
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const stamp=x=>typeof x==="string"&&Number.isFinite(Date.parse(x));
const fail=where=>{throw Error("Publication conflict or superseded data: "+where)};
const roster=key=>"docs/data/rosters_"+key+".json";

function validFresh(v){
  if(v?.version!==1||!object(v.alliances)) fail(FRESH);
  for(const [key,fields] of Object.entries(v.alliances)){
    if(!/^[a-z0-9-]+$/.test(key)||!object(fields)) fail(FRESH);
    for(const [field,t] of Object.entries(fields))
      if(!["infosCapturedAt","compositionCapturedAt","rostersCapturedAt"].includes(field)||!stamp(t)) fail(FRESH);
  }
  return v;
}

// An observation can cover an older incomplete observation, or the same clear
// with at least as recent an incomplete observation. Never invent clear dates.
function covers(current,next){
  if(eq(current,next))return true;
  if(!object(current)||!object(next)||current.baseline!==next.baseline)return false;
  const a=current.firstClearObservedAt,b=next.firstClearObservedAt;
  if(b!==null&&a!==b)return false;
  if(a!==null&&!stamp(a))return false;
  const x=current.lastIncompleteObservedAt,y=next.lastIncompleteObservedAt;
  return y===undefined ? true : stamp(x)&&stamp(y)&&Date.parse(x)>=Date.parse(y)&&
    (a===null||Date.parse(x)<Date.parse(a));
}
export function mergeDdObservations(base,next,current,{staleIncomplete=()=>false}={}){
  for(const v of [base,next,current])
    if(v?.version!==1||!object(v.observations))fail(DD);
  const out=structuredClone(current);
  for(const [group,entries] of Object.entries(base.observations)){
    if(!object(entries)||!object(next.observations[group]))fail(DD+"/"+group);
    for(const key of Object.keys(entries))if(!(key in next.observations[group]))fail(DD+"/"+group);
  }
  for(const [group,entries] of Object.entries(next.observations)){
    if(!object(entries))fail(DD+"/"+group);
    for(const [key,n] of Object.entries(entries)){
      const b=base.observations[group]?.[key],c=current.observations[group]?.[key];
      if(eq(b,n)||covers(c,n))continue;
      if(!object(n)||typeof n.baseline!=="boolean"||
        !(n.firstClearObservedAt===null||stamp(n.firstClearObservedAt))||
        !(n.lastIncompleteObservedAt===undefined||stamp(n.lastIncompleteObservedAt)))fail(DD+"/"+group+"/"+key);
      let merged=n;
      if(!eq(b,c)){
        // Concurrent observations of the same non-baseline player can be
        // combined only if every incomplete observation precedes the earliest
        // recorded clear. Otherwise retain the candidate for human review.
        const fields=new Set(["baseline","firstClearObservedAt","lastIncompleteObservedAt"]);
        if(!object(c)||!object(b)||c.baseline!==false||n.baseline!==false||
          [b,c,n].some(v=>Object.keys(v).some(k=>!fields.has(k)))||
          ![c,n].every(v=>(v.firstClearObservedAt===null||stamp(v.firstClearObservedAt))&&
            (v.lastIncompleteObservedAt===undefined||stamp(v.lastIncompleteObservedAt))))
          fail(DD+"/"+group+"/"+key);
        const clears=[c.firstClearObservedAt,n.firstClearObservedAt].filter(stamp)
          .sort((x,y)=>Date.parse(x)-Date.parse(y));
        const incomplete=[c.lastIncompleteObservedAt,n.lastIncompleteObservedAt].filter(stamp)
          .sort((x,y)=>Date.parse(y)-Date.parse(x))[0];
        if(clears.length&&incomplete&&Date.parse(incomplete)>=Date.parse(clears[0])){
          // The old publisher observed every alliance using the global
          // publication time. A candidate with unchanged source files can
          // therefore contain a fictitious later incomplete observation.
          if(staleIncomplete(key,b,n,c))continue;
          fail(DD+"/"+group+"/"+key);
        }
        merged={baseline:false,firstClearObservedAt:clears[0]||null,
          ...(incomplete?{lastIncompleteObservedAt:incomplete}:{})};
      }
      out.observations[group]??={};
      out.observations[group][key]=structuredClone(merged);
    }
  }
  return out;
}

// Plan only the explicitly scoped roster transaction. All other publications
// continue through the generic publisher. read and blob refer to immutable trees.
export function planRosterPublication({paths,read,blob}){
  const cp=ROSTER_IMPORT_STATE_PATH;
  const [base,next,current]=["base","next","current"].map(r=>parseRosterImportState(read(r,cp)));
  const keys=Object.keys(next.alliances).filter(k=>base.alliances[k]!==next.alliances[k]);
  if(!keys.length)fail(cp);
  for(const k of Object.keys(base.alliances))if(!(k in next.alliances))fail(cp);
  const allowed=new Set([cp,FRESH,DD,META,AGG,...keys.map(roster)]);
  if(paths.some(p=>!allowed.has(p)))fail("unexpected roster publication path");
  const fresh=["base","next","current"].map(r=>validFresh(read(r,FRESH)));
  const mergedFresh=structuredClone(fresh[2]), mergedCp=structuredClone(current);
  const restore=[];
  for(const key of keys){
    const n=next.alliances[key],b=base.alliances[key],c=current.alliances[key],p=roster(key);
    if(b&&n<=b)fail(cp+"/"+key);
    const oldBlob=blob("base",p),newBlob=blob("next",p),curBlob=blob("current",p);
    if(!newBlob)fail(p);
    if(c&&c>=n){
      if(curBlob!==newBlob)fail(p+" (newer or conflicting campaign)");
    }else{
      if(c!==b||!(curBlob===oldBlob||curBlob===newBlob))fail(p);
      if(curBlob!==newBlob)restore.push(p);
      mergedCp.alliances[key]=n;
    }
  }
  for(const [key,fields] of Object.entries(fresh[1].alliances)){
    for(const [field,t] of Object.entries(fields)){
      if(t===fresh[0].alliances[key]?.[field])continue;
      if(field==="rostersCapturedAt"&&!keys.includes(key))fail(FRESH+"/"+key);
      const old=mergedFresh.alliances[key]?.[field];
      if(!old||Date.parse(t)>Date.parse(old)){
        mergedFresh.alliances[key]??={};
        mergedFresh.alliances[key][field]=t;
      }
    }
  }
  const writes=new Map([[cp,mergedCp],[FRESH,mergedFresh]]);
  let ignoredStale=0,registry;
  const norm=s=>String(s??"").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
  const staleIncomplete=(id,b,n,c)=>{
    if(b.firstClearObservedAt!==null||n.firstClearObservedAt!==null||
      !stamp(c.firstClearObservedAt)||!stamp(b.lastIncompleteObservedAt)||
      !stamp(c.lastIncompleteObservedAt)||
      Date.parse(b.lastIncompleteObservedAt)>Date.parse(c.lastIncompleteObservedAt))return false;
    registry??=read("current","docs/data/alliances.json");
    if(!Array.isArray(registry))return false;
    const prefix=id.split(":")[0];
    const matches=registry.filter(a=>norm(a.key)===prefix||norm(a.name)===prefix);
    if(matches.length!==1)return false;
    const key=matches[0].key,p=roster(key),before=base.alliances[key],
      proposed=next.alliances[key],now=current.alliances[key];
    const oldTime=fresh[0].alliances[key]?.rostersCapturedAt,
      newTime=fresh[2].alliances[key]?.rostersCapturedAt;
    if(!before||proposed!==before||!now||now<=before||!stamp(oldTime)||!stamp(newTime)||
      Date.parse(newTime)<=Date.parse(oldTime))return false;
    const oldBlob=blob("base",p),nextBlob=blob("next",p),currentBlob=blob("current",p);
    if(!oldBlob||oldBlob!==nextBlob||!currentBlob||currentBlob===oldBlob)return false;
    ignoredStale++;
    return true;
  };
  if(paths.includes(DD))writes.set(DD,mergeDdObservations(...["base","next","current"].map(r=>read(r,DD)),{staleIncomplete}));
  if(paths.includes(META)){
    const n=read("next",META),c=read("current",META);
    if(!stamp(n?.updatedAt)||!stamp(c?.updatedAt))fail(META);
    writes.set(META,Date.parse(n.updatedAt)>Date.parse(c.updatedAt)?n:c);
  }
  return {restore,writes,ignoredStale};
}
