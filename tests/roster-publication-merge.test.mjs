import test from "node:test";
import assert from "node:assert/strict";
import {planRosterPublication,mergeDdObservations} from "../scripts/lib/roster-publication-merge.mjs";
const cp=".github/roster-r2-import-state.json",f="docs/data/member-data-freshness.json",
  dd="docs/data/dd-first-clears.json",meta="docs/data/rosters-meta.json",agg="docs/data/rosters.json",
  a="docs/data/rosters_a.json";
const t1="2026-12-19T10:00:00Z",t2="2026-12-20T10:00:00Z",t3="2026-12-20T11:00:00Z";
const obs=t=>({firstClearObservedAt:null,baseline:false,lastIncompleteObservedAt:t});
const archive=x=>({version:1,observations:{dd:{player:x}}});
test("DD evidence already covered is retained without rolling back timestamps",()=>{
  assert.deepEqual(mergeDdObservations(archive(obs(t1)),archive(obs(t2)),archive(obs(t3))),archive(obs(t3)));
});
test("ambiguous DD clear dates remain retained for review",()=>{
  const clear=t=>({...obs(t1),firstClearObservedAt:t});
  assert.throws(()=>mergeDdObservations(archive(obs(t1)),archive(obs(t3)),archive(clear(t2))),/conflict/);
  assert.equal(mergeDdObservations(archive(obs(t1)),archive(clear(t2)),archive(clear(t3)))
    .observations.dd.player.firstClearObservedAt,t2);
});
test("a new DD observation is applied only against unchanged base",()=>{
  assert.deepEqual(mergeDdObservations(archive(obs(t1)),archive(obs(t2)),archive(obs(t1))),archive(obs(t2)));
});
function fixture(){
  const state=(campaign)=>({version:1,alliances:{a:campaign}});
  const fresh=t=>({version:1,alliances:{a:{rostersCapturedAt:t}}});
  const data={base:{[cp]:state("2026-12-19-pm"),[f]:fresh(t1),[dd]:archive(obs(t1)),[meta]:{updatedAt:t1}},
    next:{[cp]:state("2026-12-20-am"),[f]:fresh(t2),[dd]:archive(obs(t2)),[meta]:{updatedAt:t2}},
    current:{[cp]:state("2026-12-20-am"),[f]:fresh(t2),[dd]:archive(obs(t3)),[meta]:{updatedAt:t3}}};
  const blobs={base:"old",next:"new",current:"new"};
  return {data,blobs,plan:()=>planRosterPublication({paths:[cp,f,dd,meta,agg,a],read:(r,p)=>data[r][p],blob:r=>blobs[r]})};
}
test("shared checkpoint and auxiliary evidence already present close idempotently",()=>{
  const x=fixture(),p=x.plan();
  assert.deepEqual(p.restore,[]);
  for(const [k,v] of p.writes)assert.deepEqual(v,x.data.current[k]);
});
test("independent alliance publication advances its checkpoint and preserves others",()=>{
  const x=fixture();x.data.current[cp].alliances.a="2026-12-19-pm";x.blobs.current="old";
  x.data.current[cp].alliances.b="2026-12-20-pm";
  assert.deepEqual(x.plan().restore,[a]);
  assert.equal(x.plan().writes.get(cp).alliances.b,"2026-12-20-pm");
});
test("different roster on same or newer campaign is never overwritten",()=>{
  const x=fixture();x.blobs.current="other";
  assert.throws(x.plan,/conflict/);
  x.data.current[cp].alliances.a="2026-12-20-pm";
  assert.throws(x.plan,/conflict/);
});
test("unrelated files cannot enter the scoped transaction",()=>{
  const x=fixture();
  assert.throws(()=>planRosterPublication({paths:[cp,"docs/data/other.json"],read:(r,p)=>x.data[r][p],blob:r=>x.blobs[r]}),/conflict/);
});

import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {join,dirname} from "node:path";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
import {publish} from "../scripts/lib/publish-main.mjs";
const git=(cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
function put(dir,path,value){
  mkdirSync(dirname(join(dir,path)),{recursive:true});
  writeFileSync(join(dir,path),typeof value==="string"?value:JSON.stringify(value,null,2)+"\n");
}
test("retained roster replay merges evidence, verifies aggregate and removes tag",async()=>{
  const root=mkdtempSync(join(tmpdir(),"roster-publish-")),bare=join(root,"remote"),aDir=join(root,"a"),bDir=join(root,"b");
  try{
    mkdirSync(bare);git(bare,"init","--bare","--initial-branch=main");
    git(root,"clone",bare,aDir);git(aDir,"config","user.name","Test");git(aDir,"config","user.email","test@example.org");
    const state=campaign=>({version:1,alliances:{a:campaign}});
    const fresh=t=>({version:1,alliances:{a:{rostersCapturedAt:t}}});
    const aggScript='import fs from "node:fs";fs.writeFileSync("docs/data/rosters.json",fs.readFileSync("docs/data/rosters_a.json"));';
    for(const [p,v] of [[cp,state("2026-12-19-pm")],[f,fresh(t1)],[dd,archive(obs(t1))],
      [meta,{updatedAt:t1}],[a,"old"],[agg,"old"],["scripts/merge-rosters.mjs",aggScript]])put(aDir,p,v);
    git(aDir,"add",".");git(aDir,"commit","-m","base");git(aDir,"push","origin","main");
    git(root,"clone",bare,bDir);git(bDir,"config","user.name","Test");git(bDir,"config","user.email","test@example.org");
    const update=(dir,t)=>{for(const [p,v] of [[cp,state("2026-12-20-am")],[f,fresh(t2)],
      [dd,archive(obs(t))],[meta,{updatedAt:t}],[a,"new"],[agg,"new"]])put(dir,p,v)};
    update(aDir,t2);git(aDir,"commit","-am","candidate");
    const ref="refs/tags/losp-publication/100-1";git(aDir,"push","origin","HEAD:"+ref);
    update(bDir,t3);git(bDir,"commit","-am","concurrent");git(bDir,"push","origin","main");
    assert.equal((await publish({cwd:bDir,resume:ref})).status,"already-published");
    assert.equal(git(bDir,"ls-remote","--refs","origin",ref),"");
  }finally{rmSync(root,{recursive:true,force:true})}
});
test("only proven unchanged source rosters may discard stale derived incomplete observations",()=>{
  const base={version:1,alliances:{"french-legion":"2026-12-19-pm",a:"2026-12-19-pm"}};
  const next=structuredClone(base);next.alliances.a="2026-12-20-am";
  const current=structuredClone(base);current.alliances["french-legion"]="2026-12-20-am";
  const fr=(t)=>({version:1,alliances:{"french-legion":{rostersCapturedAt:t1},a:{rostersCapturedAt:t1}}});
  const f0=fr(),f1=fr(),f2=fr();f1.alliances.a.rostersCapturedAt=t2;f2.alliances["french-legion"].rostersCapturedAt=t2;
  const dd0=archive(obs(t1)),dd1=archive(obs(t3)),dd2=archive({...obs(t1),firstClearObservedAt:t2});
  for(const d of [dd0,dd1,dd2]){d.observations.dd={"frenchlegion:player":d.observations.dd.player};}
  const data={base:{[cp]:base,[f]:f0,[dd]:dd0},next:{[cp]:next,[f]:f1,[dd]:dd1},
    current:{[cp]:current,[f]:f2,[dd]:dd2,"docs/data/alliances.json":[{key:"french-legion",name:"French Legion"}]}};
  const blob=(r,p)=>p.endsWith("french-legion.json")?(r==="current"?"new":"old"):(r==="next"?"new":"old");
  const plan=()=>planRosterPublication({paths:[cp,f,dd,a],read:(r,p)=>data[r][p],blob});
  assert.equal(plan().ignoredStale,1);
  assert.deepEqual(plan().writes.get(dd),dd2);
  data.current[cp].alliances["french-legion"]="2026-12-19-pm";
  assert.throws(plan,/conflict/);
});
