import {planRosterPublication} from "./roster-publication-merge.mjs";
import {spawnSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

const PREFIX="refs/tags/losp-publication/";
const FRESH="docs/data/member-data-freshness.json";
function git(args,{cwd,allowFailure=false}={}){
  const r=spawnSync("git",args,{cwd,encoding:"utf8",maxBuffer:64*1024*1024});
  if(r.error) throw r.error;
  if(r.status!==0&&!allowFailure) throw Error(`git ${args[0]} failed: ${r.stderr}`);
  return {ok:r.status===0,out:r.stdout||"",err:r.stderr||""};
}
const value=(ref,path,cwd)=>git(["ls-tree",ref,"--",path],{cwd}).out.trim();
const readJson=(ref,path,cwd)=>JSON.parse(git(["show",`${ref}:${path}`],{cwd}).out);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Merge independent capture updates; reject data older than the remote capture.
export function mergeFreshness(base,proposed,current){
  for(const v of [base,proposed,current])
    if(v?.version!==1||!v.alliances||typeof v.alliances!=="object") throw Error("Invalid freshness metadata");
  const result=structuredClone(current);
  for(const [key,fields] of Object.entries(proposed.alliances)){
    for(const [field,stamp] of Object.entries(fields)){
      if(equal(stamp,base.alliances[key]?.[field])) continue;
      if(!["infosCapturedAt","compositionCapturedAt","rostersCapturedAt"].includes(field)||
         !Number.isFinite(Date.parse(stamp))) throw Error("Invalid capture timestamp");
      const existing=result.alliances[key]?.[field];
      if(existing&&(!Number.isFinite(Date.parse(existing))||Date.parse(stamp)<Date.parse(existing)))
        throw Error(`Publication superseded: ${key}/${field}`);
      if(!existing||Date.parse(stamp)>Date.parse(existing)){
        result.alliances[key]??={};
        result.alliances[key][field]=stamp;
      }
    }
  }
  return result;
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Candidate is a single local commit whose parent is the generation checkout.
// A public staging tag makes the approved output recoverable across runner loss.
export async function publish({resume,runId=process.env.GITHUB_RUN_ID,attempt=process.env.GITHUB_RUN_ATTEMPT||"1",cwd=process.cwd()}={}){
  const started=Date.now();
  const event=(stage,details={})=>console.log(JSON.stringify({type:"publication-telemetry",stage,runId,attempt,elapsedMs:Date.now()-started,...details}));
  const ref=resume||`${PREFIX}${runId}-${attempt}`;
  if(!/^refs\/tags\/losp-publication\/[a-zA-Z0-9-]+$/.test(ref)||(!resume&&!runId))
    throw Error("A valid publication identifier is required");
  event("started",{ref,resume:Boolean(resume)});
  let candidate;
  if(resume){
    git(["fetch","origin",`${ref}:${ref}`],{cwd});
    candidate=git(["rev-parse",ref],{cwd}).out.trim();
  }else{
    candidate=git(["rev-parse","HEAD"],{cwd}).out.trim();
    for(let n=1;n<=3;n++){
      const staged=git(["push","origin",`${candidate}:${ref}`],{cwd,allowFailure:true});
      event(staged.ok?"retained":"retain-refused",{ref,try:n});
      if(staged.ok) break;
      if(n===3) throw Error(`Could not retain publication: ${staged.err}`);
      await pause(n*1000);
    }
  }
  // The staged commit has exactly one parent.
  const parent=git(["rev-parse",`${candidate}^`],{cwd}).out.trim();
  const paths=git(["diff","--no-renames","--name-only","-z",parent,candidate],{cwd}).out.split("\0").filter(Boolean);
  if(!paths.length) throw Error("Empty publication candidate");
  console.log("Publication pending",ref,"files",paths.length,new Date().toISOString());
  const temp=mkdtempSync(join(tmpdir(),"losp-publish-"));
  const work=join(temp,"tree");
  let added=false;
  try{
    for(let n=1;n<=5;n++){
      event("refresh-main",{try:n});
      git(["fetch","origin","main"],{cwd});
      const head=git(["rev-parse","FETCH_HEAD"],{cwd}).out.trim();
      if(added){git(["worktree","remove","--force",work],{cwd});added=false;}
      git(["worktree","add","--detach",work,head],{cwd});added=true;
      const apply=[], merges=[];
      let refreshTeams=false;
      const rosterPlan=paths.includes(".github/roster-r2-import-state.json")
        ?planRosterPublication({paths,
          read:(r,p)=>readJson({base:parent,next:candidate,current:head}[r],p,cwd),
          blob:(r,p)=>value({base:parent,next:candidate,current:head}[r],p,cwd)})
        :null;
      if(rosterPlan){
        if(rosterPlan.ignoredStale)event("stale-derived-observation-skipped",{count:rosterPlan.ignoredStale,ref});
        // Verify the published aggregate against its actual per-alliance sources.
        const rebuild=()=>{
          const r=spawnSync(process.execPath,["scripts/merge-rosters.mjs"],{cwd:work,encoding:"utf8",maxBuffer:8*1024*1024});
          if(r.status!==0)throw Error("Roster aggregate rebuild failed: "+r.stderr);
        };
        rebuild();
        if(!git(["diff","--quiet","HEAD","--","docs/data/rosters.json"],{cwd:work,allowFailure:true}).ok)
          throw Error("Publication conflict or superseded data: current roster aggregate is inconsistent");
        if(rosterPlan.restore.length){
          git(["restore",`--source=${candidate}`,"--staged","--worktree","--",...rosterPlan.restore],{cwd:work});
          rebuild();
          git(["add","--","docs/data/rosters.json"],{cwd:work});
        }
        for(const [p,data] of rosterPlan.writes){
          if(equal(data,readJson(head,p,cwd)))continue;
          writeFileSync(join(work,p),JSON.stringify(data,null,2)+"\n");
          git(["add","--",p],{cwd:work});
        }
      }
      for(const path of rosterPlan?[]:paths){
        const before=value(parent,path,cwd), next=value(candidate,path,cwd), remote=value(head,path,cwd);
        if(remote===next) continue;
        if(path===FRESH&&before&&next&&remote){ merges.push(path); continue; }
        if(remote===before) apply.push(path);
        else if(paths.length===1&&path==="docs/data/teams.json"){
          // A newer Teams publication won the race. Read the current Sheet again
          // from the latest main checkout before publishing.
          refreshTeams=true;
        }
        else { event("conflict",{path,ref}); throw Error(`Publication conflict or superseded data: ${path}; retained ${ref}`); }
      }
      if(!rosterPlan&&!apply.length&&!merges.length&&!refreshTeams){
        git(["fetch","origin","main"],{cwd});
        if(git(["rev-parse","FETCH_HEAD"],{cwd}).out.trim()!==head)continue;
        console.log("Publication already present",ref);
        git(["push","origin",`:${ref}`],{cwd,allowFailure:true});
        event("already-published",{head,ref});
        return {status:"already-published",head};
      }
      if(apply.length) git(["restore",`--source=${candidate}`,"--staged","--worktree","--",...apply],{cwd:work});
      if(refreshTeams){
        console.log("Refreshing Teams from the current Sheet");
        const r=spawnSync(process.execPath,["scripts/fetch-teams.mjs"],{cwd:work,encoding:"utf8",maxBuffer:8*1024*1024});
        if(r.status!==0) throw Error(`Teams refresh failed; retained ${ref}: ${r.stderr}`);
        git(["add","--","docs/data/teams.json"],{cwd:work});
      }
      for(const path of merges){
        const merged=mergeFreshness(readJson(parent,path,cwd),readJson(candidate,path,cwd),readJson(head,path,cwd));
        writeFileSync(join(work,path),JSON.stringify(merged,null,2)+"\n");
        git(["add","--",path],{cwd:work});
      }
      if(git(["diff","--cached","--quiet"],{cwd:work,allowFailure:true}).ok){
        git(["fetch","origin","main"],{cwd});
        if(git(["rev-parse","FETCH_HEAD"],{cwd}).out.trim()!==head)continue;
        git(["push","origin",`:${ref}`],{cwd,allowFailure:true});
        event("already-published",{head,ref});
        return {status:"already-published",head};
      }
      const message=git(["show","-s","--format=%B",candidate],{cwd}).out.trim();
      git(["-c","user.name=github-actions[bot]","-c","user.email=41898282+github-actions[bot]@users.noreply.github.com","commit","-m",message],{cwd:work});
      const commit=git(["rev-parse","HEAD"],{cwd:work}).out.trim();
      console.log("Publishing",commit,"attempt",n,new Date().toISOString());
      const pushStarted=Date.now();
      const push=git(["push","origin","HEAD:refs/heads/main"],{cwd:work,allowFailure:true});
      event(push.ok?"push-accepted":"push-refused",{try:n,pushMs:Date.now()-pushStarted,commit});
      if(push.ok){
        git(["fetch","origin","main"],{cwd});
        if(!git(["merge-base","--is-ancestor",commit,"FETCH_HEAD"],{cwd,allowFailure:true}).ok)
          throw Error(`Remote verification failed; retained ${ref}`);
        const changed=git(["diff","--name-only",commit,"FETCH_HEAD","--",...paths],{cwd}).out.trim().split("\n").filter(Boolean);
        event("confirmed",{commit,ref,try:n,subsequentlyChanged:changed});
        console.log("Publication confirmed",commit,ref);
        git(["push","origin",`:${ref}`],{cwd,allowFailure:true});
        return {status:"published",commit};
      }
      console.log(`Push refused, attempt ${n}/5`,push.err);
      if(n<5){ event("retry",{try:n+1}); await pause(n*1000); }
    }
    throw Error(`Publication retries exhausted; retained ${ref}`);
  }catch(error){
    event("failed",{ref,reason:error.message});
    throw error;
  }finally{
    if(added) git(["worktree","remove","--force",work],{cwd,allowFailure:true});
    rmSync(temp,{recursive:true,force:true});
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  publish({resume:process.argv[2]}).catch(error=>{console.error(error.message);process.exitCode=/^Publication (conflict or superseded data|superseded):/.test(error.message)?2:1;});
}

