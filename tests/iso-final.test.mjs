import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { convertCharacter } from "../scripts/lib/roster-r2-import.mjs";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const ctx = { URL };
runInNewContext(read("docs/iso-display.js"), ctx);
const iso = ctx.LoSPIsoDisplay;
const catalog = JSON.parse(read("docs/data/iso-icons.json"));
const equipped = (cls, color, level) => ({isoClass:cls, isoColor:color, isoClassLevel:level});

test("all equipped levels and cumulative boundaries", () => {
  for (const cls of ["striker","raider","fortifier","skirmisher","healer"]) {
    for (const [index,color] of ["green","blue","purple","orange"].entries()) {
      for (let level=1;level<=5;level++) {
        const cumulative=index*5+level;
        const v=iso.resolve(equipped(cls,color,cumulative),catalog);
        assert.equal(v.level,level);
        assert.equal(v.tier,index+1);
        assert.ok(v.url);
        assert.equal(iso.unlocked(cumulative).color,color);
      }
    }
  }
  for (const n of [0,21,-1,1.5,null,"",false]) assert.equal(iso.classLevel(n),null);
  for (const [a,b] of [[5,6],[10,11],[15,16]]) {
    assert.equal(iso.classLevel(a),5);
    assert.equal(iso.classLevel(b),1);
  }
});

test("equipped changes, unlocks and missing data remain distinct", () => {
  const a=equipped("raider","purple",14), b=equipped("raider","purple",15);
  assert.equal(iso.compare(a,b,18,18).equippedChanged,true);
  assert.equal(iso.compare(a,a,14,18).equippedChanged,false);
  assert.equal(iso.compare(a,a,14,18).unlockAfter,"T4 · niv. 3");
  assert.equal(iso.compare(a,a,18,18).unlockChanged,false);
  assert.equal(iso.compare(a,equipped("striker","purple",14),14,14).equippedChanged,true);
  assert.equal(iso.compare(a,equipped("raider","orange",16),14,16).equippedChanged,true);
  assert.equal(iso.compare({},b,0,13).equippedChanged,false);
  assert.equal(iso.compare({isoExplicitZero:true},b,0,13).equippedChanged,true);
  assert.equal(iso.resolve({isoClass:"raider",isoMax:18},catalog).url,"");
  assert.equal(iso.resolve(equipped("unknown","orange",18),catalog).url,"");
  assert.equal(iso.resolve(equipped("raider","unknown",18),catalog).url,"");
  assert.equal(iso.resolve(equipped("raider","orange",null),catalog).level,null);
});

test("archived Codex examples retain class and equipped level", () => {
  const cases=[
    ["orange,3,3,3,3,3,striker,18","striker","orange",3],
    ["orange,1,1,1,1,1,raider,0,0,0,0,16","raider","orange",1],
    ["orange,1,1,1,1,1,raider,13,13,13,15,15","raider","orange",5],
    ["purple,5,5,5,5,5,raider,15,15,15,15,15","raider","purple",5],
    ["orange,0,0,0,0,0,raider,0,0,0,0,15","raider","orange",5]
  ];
  for (const [csv,cls,color,level] of cases) {
    const raw=convertCharacter({id:"Example",power:100,iso8:csv},{});
    const v=iso.resolve(raw,catalog);
    assert.deepEqual([v.cls,v.color,v.level],[cls,color,level]);
  }
});
