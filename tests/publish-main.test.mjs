import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync,spawn,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mergeFreshness,publish} from "../scripts/lib/publish-main.mjs";

const git=(cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
const put=(dir,name,data)=>writeFileSync(join(dir,name),data);
function setup(){
  const root=mkdtempSync(join(tmpdir(),"publish-test-"));
  const bare=join(root,"remote.git"), a=join(root,"a"), b=join(root,"b");
  mkdirSync(bare);git(bare,"init","--bare","--initial-branch=main");
  git(root,"clone",bare,a);
  git(a,"config","user.name","Test");git(a,"config","user.email","test@example.org");
  put(a,"one","base");put(a,"two","base");git(a,"add",".");git(a,"commit","-m","base");git(a,"push","origin","main");
  git(root,"clone",bare,b);git(b,"config","user.name","Test");git(b,"config","user.email","test@example.org");
  return {root,a,b,bare,cleanup:()=>rmSync(root,{recursive:true,force:true})};
}
test("independent publication survives a changed main and removes its staging tag",async()=>{
  const t=setup();try{
    put(t.a,"one","new");git(t.a,"commit","-am","one");
    put(t.b,"two","other");git(t.b,"commit","-am","two");git(t.b,"push","origin","main");
    assert.equal((await publish({cwd:t.a,runId:"1"})).status,"published");
    git(t.b,"pull","--ff-only");
    assert.equal(readFileSync(join(t.b,"one"),"utf8"),"new");
    assert.equal(readFileSync(join(t.b,"two"),"utf8"),"other");
    assert.equal(git(t.b,"ls-remote","--refs","origin","refs/tags/losp-publication/*"),"");
  }finally{t.cleanup();}
});
test("conflicting changes are retained for recovery without overwriting main",async()=>{
  const t=setup();try{
    put(t.a,"one","old");git(t.a,"commit","-am","old");
    put(t.b,"one","new");git(t.b,"commit","-am","new");git(t.b,"push","origin","main");
    await assert.rejects(publish({cwd:t.a,runId:"2"}),/conflict/);
    assert.match(git(t.a,"ls-remote","--refs","origin","refs/tags/losp-publication/*"),/2-1/);
    await assert.rejects(publish({cwd:t.a,resume:"refs/tags/losp-publication/2-1"}),/conflict/);
    const script=fileURLToPath(new URL("../scripts/lib/publish-main.mjs",import.meta.url));
    const cli=spawnSync(process.execPath,[script,"refs/tags/losp-publication/2-1"],{cwd:t.b,encoding:"utf8"});
    assert.equal(cli.status,2,cli.stderr);
    assert.equal(git(t.bare,"show","main:one"),"new");
  }finally{t.cleanup();}
});
test("interruption after staging can resume and replay is idempotent",async()=>{
  const t=setup();try{
    put(t.a,"one","new");git(t.a,"commit","-am","one");
    const ref="refs/tags/losp-publication/3-1";
    git(t.a,"push","origin",`HEAD:${ref}`);
    assert.equal((await publish({cwd:t.b,resume:ref})).status,"published");
    assert.equal(git(t.bare,"show","main:one"),"new");
  }finally{t.cleanup();}
});
test("freshness merges independent fields and never reduces capture times",()=>{
  const base={version:1,alliances:{a:{rostersCapturedAt:"2026-12-01T00:00:00Z"}}};
  const proposed={version:1,alliances:{a:{rostersCapturedAt:"2026-12-02T00:00:00Z",infosCapturedAt:"2026-12-03T00:00:00Z"}}};
  const current={version:1,alliances:{a:{rostersCapturedAt:"2026-12-04T00:00:00Z"},b:{}}};
  assert.throws(()=>mergeFreshness(base,proposed,current),/superseded/);
  proposed.alliances.a.rostersCapturedAt="2026-12-05T00:00:00Z";
  assert.deepEqual(mergeFreshness(base,proposed,current).alliances.a,{
    rostersCapturedAt:"2026-12-05T00:00:00Z",infosCapturedAt:"2026-12-03T00:00:00Z"
  });
});
test("a rejected push retries without force and confirms the remote commit",async()=>{
  const t=setup();try{
    const hook=join(t.bare,"hooks","pre-receive");
    writeFileSync(hook,`#!/bin/sh
while read old new ref; do
  if [ "$ref" = refs/heads/main ] && [ ! -f "$GIT_DIR/rejected-once" ]; then
    touch "$GIT_DIR/rejected-once"
    echo "simulated transient refusal" >&2
    exit 1
  fi
done
exit 0
`,{mode:0o755});
    put(t.a,"one","new");git(t.a,"commit","-am","one");
    const result=await publish({cwd:t.a,runId:"4"});
    assert.equal(result.status,"published");
    assert.equal(git(t.bare,"show","main:one"),"new");
  }finally{t.cleanup();}
});
test("confirmation interrupted after push can be replayed without another commit",async()=>{
  const t=setup();try{
    const hook=join(t.bare,"hooks","pre-receive");
    writeFileSync(hook,`#!/bin/sh
while read old new ref; do
  case "$ref:$new" in
    refs/tags/losp-publication/*:0000000000000000000000000000000000000000)
      [ -f "$GIT_DIR/allow-delete" ] || exit 1;;
  esac
done
exit 0
`,{mode:0o755});
    put(t.a,"one","new");git(t.a,"commit","-am","one");
    await publish({cwd:t.a,runId:"5"});
    const head=git(t.bare,"rev-parse","main");
    writeFileSync(join(t.bare,"allow-delete"),"yes");
    assert.equal((await publish({cwd:t.b,resume:"refs/tags/losp-publication/5-1"})).status,"already-published");
    assert.equal(git(t.bare,"rev-parse","main"),head);
    assert.equal(git(t.a,"ls-remote","--refs","origin","refs/tags/losp-publication/*"),"");
  }finally{t.cleanup();}
});
test("a burst of independent publications preserves all files",async()=>{
  const t=setup();try{
    const clones=[];
    for(let i=0;i<8;i++){
      const dir=join(t.root,`clone-${i}`);
      git(t.root,"clone",t.bare,dir);
      git(dir,"config","user.name","Test");git(dir,"config","user.email","test@example.org");
      put(dir,`item-${i}`,String(i));git(dir,"add",".");git(dir,"commit","-m",`item ${i}`);
      clones.push(dir);
    }
    await Promise.all(clones.map((cwd,i)=>publish({cwd,runId:String(10+i)})));
    for(let i=0;i<8;i++) assert.equal(git(t.bare,"show",`main:item-${i}`),String(i));
  }finally{t.cleanup();}
});

test("independent processes publish concurrently from the same base",async()=>{
  const t=setup();try{
    const dirs=[];
    for(let i=0;i<4;i++){
      const dir=join(t.root,`parallel-${i}`);
      git(t.root,"clone",t.bare,dir);
      git(dir,"config","user.name","Test");git(dir,"config","user.email","test@example.org");
      put(dir,`parallel-file-${i}`,String(i));git(dir,"add",".");git(dir,"commit","-m",`parallel ${i}`);
      dirs.push(dir);
    }
    const script=fileURLToPath(new URL("../scripts/lib/publish-main.mjs",import.meta.url));
    await Promise.all(dirs.map((cwd,i)=>new Promise((resolve,reject)=>{
      const child=spawn(process.execPath,[script],{cwd,env:{...process.env,GITHUB_RUN_ID:String(100+i),GITHUB_RUN_ATTEMPT:"1"}});
      let output="";child.stdout.on("data",d=>output+=d);child.stderr.on("data",d=>output+=d);
      child.on("error",reject);child.on("exit",code=>code===0?resolve():reject(Error(output)));
    })));
    for(let i=0;i<4;i++) assert.equal(git(t.bare,"show",`main:parallel-file-${i}`),String(i));
    assert.equal(git(t.a,"ls-remote","--refs","origin","refs/tags/losp-publication/*"),"");
  }finally{t.cleanup();}
});
