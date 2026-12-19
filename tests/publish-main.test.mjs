import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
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
  assert.deepEqual(mergeFreshness(base,proposed,current).alliances.a,{
    rostersCapturedAt:"2026-12-04T00:00:00Z",infosCapturedAt:"2026-12-03T00:00:00Z"
  });
});
