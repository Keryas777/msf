import test from "node:test";
import assert from "node:assert/strict";
import {retryDecision,recoverRun} from "../scripts/lib/r2-publication-retry.mjs";

const now=Date.parse("2026-12-19T20:00:00Z");
const repo="Keryas777/msf";
const run={id:123,run_attempt:1,repository:{full_name:repo},head_repository:{full_name:repo},
  head_branch:"main",head_sha:"a".repeat(40),path:".github/workflows/pull-rosters-r2.yml",
  event:"workflow_dispatch",status:"completed",conclusion:"cancelled",created_at:"2026-12-19T19:00:00Z"};
const decide=(r,attempt=1)=>retryDecision(r,{repo,now,eventAttempt:attempt});
test("only recent failed trusted R2 runs are eligible, with a bounded attempt count",()=>{
  assert.equal(decide(run),"retry");
  assert.equal(decide({...run,head_repository:{full_name:"other/repo"}}),"outside-scope");
  assert.equal(decide({...run,path:".github/workflows/fetch-teams.yml"}),"outside-scope");
  assert.equal(decide({...run,conclusion:"success"}),"not-retryable");
  assert.equal(decide({...run,run_attempt:3},3),"attempt-limit-or-changed");
  assert.equal(decide(run,2),"attempt-limit-or-changed");
  assert.equal(decide({...run,created_at:"2026-12-19T13:00:00Z"}),"outside-recovery-window");
  assert.equal(decide({...run,created_at:"2026-12-18T23:59:00Z"}),"outside-recovery-window");
  assert.equal(decide({...run,event:"pull_request"}),"not-retryable");
});
test("retained candidates are left to publisher recovery",()=>{
  const calls=[];
  const api=(p)=>{calls.push(p);return p.includes("matching-refs")?[{ref:"refs/tags/losp-publication/123-1"}]:run;};
  assert.equal(recoverRun({event:{workflow_run:{id:123,run_attempt:1}},repo,now,api}),"candidate-retained");
  assert.equal(calls.length,2);
});
test("retry requires the original workflow to contain the shared publisher",()=>{
  const calls=[];
  const api=(p,args)=>{calls.push([p,args]);if(p.includes("matching-refs")) return [];
    if(p.includes("/contents/")) return {content:Buffer.from("node scripts/lib/publish-main.mjs").toString("base64")};
    if(p.endsWith("/rerun")) return null;
    return run;
  };
  assert.equal(recoverRun({event:{workflow_run:{id:123,run_attempt:1}},repo,now,api}),"rerun-requested");
  assert.deepEqual(calls.at(-1),[`repos/${repo}/actions/runs/123/rerun`,["--method","POST"]]);
  const old=(p)=>p.includes("matching-refs")?[]:p.includes("/contents/")?{content:Buffer.from("git push").toString("base64")}:run;
  assert.equal(recoverRun({event:{workflow_run:{id:123,run_attempt:1}},repo,now,api:old}),"older-publisher");
});
