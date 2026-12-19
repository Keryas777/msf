import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

const allowed=new Set([
  "pull-rosters-r2.yml","pull-infos-r2.yml","pull-alliance-season-ranks-r2.yml",
  "pull-alliance-standings-r2.yml","publish-guest-joueurs.yml","publish-guest-evolution.yml"
]);

export function retryDecision(run,{repo,now=Date.now(),eventAttempt}={}){
  const path=run?.path?.split("@")[0];
  const file=path?.match(/^\.github\/workflows\/([^/]+)$/)?.[1];
  if(!repo||run?.repository?.full_name!==repo||run?.head_repository?.full_name!==repo||
     run.head_branch!=="main"||!allowed.has(file)) return "outside-scope";
  if(!["schedule","workflow_dispatch"].includes(run.event)||run.status!=="completed"||
     !["failure","cancelled","timed_out"].includes(run.conclusion)) return "not-retryable";
  if(!Number.isSafeInteger(run.id)||run.id<=0||!Number.isInteger(run.run_attempt)||
     run.run_attempt<1||run.run_attempt>=3||run.run_attempt!==eventAttempt) return "attempt-limit-or-changed";
  const created=Date.parse(run.created_at);
  if(!Number.isFinite(created)||created>now||now-created>6*3600000||
     new Date(created).toISOString().slice(0,10)!==new Date(now).toISOString().slice(0,10))
    return "outside-recovery-window";
  if(!/^[a-f0-9]{40}$/.test(run.head_sha||"")) return "invalid-sha";
  return "retry";
}

export function recoverRun({event,repo,api,now=Date.now()}){
  const id=event?.workflow_run?.id;
  if(!Number.isSafeInteger(id)||id<=0||!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo||""))
    return "invalid-event";
  const run=api(`repos/${repo}/actions/runs/${id}`);
  const decision=retryDecision(run,{repo,now,eventAttempt:event.workflow_run.run_attempt});
  if(decision!=="retry") return decision;
  // A retained candidate belongs to the existing publication recovery workflow.
  const ref=`tags/losp-publication/${id}-${run.run_attempt}`;
  if(api(`repos/${repo}/git/matching-refs/${ref}`).some(x=>x.ref===`refs/${ref}`))
    return "candidate-retained";
  const path=run.path.split("@")[0];
  const file=api(`repos/${repo}/contents/${path}?ref=${run.head_sha}`);
  if(!file.content||!Buffer.from(file.content,"base64").toString("utf8").includes("node scripts/lib/publish-main.mjs"))
    return "older-publisher";
  api(`repos/${repo}/actions/runs/${id}/rerun`,["--method","POST"]);
  return "rerun-requested";
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const api=(endpoint,args=[])=>{
    const out=execFileSync("gh",["api",endpoint,...args],{encoding:"utf8",maxBuffer:16*1024*1024});
    return out.trim()?JSON.parse(out):null;
  };
  const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"));
  try{console.log(JSON.stringify({type:"r2-publication-recovery",run:event.workflow_run?.id,
    result:recoverRun({event,repo:process.env.GITHUB_REPOSITORY,api})}));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
