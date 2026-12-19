import {spawnSync} from "node:child_process";
import {readdir} from "node:fs/promises";
import {resolve} from "node:path";

const baseline=process.argv[2];
if(!baseline)throw Error("Baseline worktree required");
async function run(directory){
  const files=(await readdir(resolve(directory,"tests"))).filter(name=>name.endsWith(".test.mjs")).sort()
    .map(name=>"tests/"+name);
  const result=spawnSync(process.execPath,["--test","--test-concurrency=4","--test-reporter=tap",...files],
    {cwd:directory,encoding:"utf8",maxBuffer:64*1024*1024,timeout:600000});
  if(result.error||result.signal)throw result.error||Error("Test process terminated: "+result.signal);
  const failures=[...result.stdout.matchAll(/^not ok \d+ - (.+)$/gm)].map(match=>match[1]);
  if(result.status!==0&&!failures.length)throw Error("Test runner failed without individual results: "+result.stderr);
  return failures;
}
const before=await run(resolve(baseline)),after=await run(process.cwd());
const counts=list=>list.reduce((map,name)=>map.set(name,(map.get(name)||0)+1),new Map());
const old=counts(before),added=[];
for(const name of after){
  if(old.get(name)>0)old.set(name,old.get(name)-1);
  else added.push(name);
}
console.log("Baseline failures:",before.length,"Current failures:",after.length,"New failures:",added.length);
for(const name of added)console.error("New failure:",name);
if(added.length)process.exitCode=1;
