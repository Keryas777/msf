import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const window={addEventListener(){}};
const context={window,document:{querySelector:()=>({})},Intl,Date,URL};
runInNewContext(read("docs/iso-display.js"),window);
const source=read("docs/evolution.js").replace(/\n  boot\(\);\n\}\)\(\);\s*$/,
  "\n  globalThis.testDiff = diffSnapshots;\n})();");
assert.notEqual(source,read("docs/evolution.js"));
runInNewContext(source,context);
const snapshot=(id,iso,isoMax)=>({chars:{[id]:{power:100,isoMax}},iso:{[id]:iso}});
const equipped=(isoClass,isoColor,isoClassLevel)=>({isoClass,isoColor,isoClassLevel});
const changes=(a,b)=>context.testDiff(a,b).cards[0]?.changes||[];
test("Bastion compares equipped levels and tiers",()=>{
  const result=changes(snapshot("bastion",equipped("raider","purple",14),14),
    snapshot("bastion",equipped("raider","orange",18),18));
  assert.equal(result[0].label,"ISO");
  assert.match(result[0].oldValue,/violet.*niv. 4/);
  assert.match(result[0].newValue,/orange.*niv. 3/);
});
test("Kang shows same-tier levels and class changes",()=>{
  const a=snapshot("kang",equipped("striker","purple",12),15);
  const b=snapshot("kang",equipped("striker","purple",14),15);
  assert.match(changes(a,b)[0].newValue,/niv. 4/);
  assert.equal(changes(a,a).length,0);
  assert.equal(changes(a,snapshot("kang",equipped("raider","purple",12),15))[0].label,"ISO");
});
test("Speedball distinguishes unreported, unequipped and unlocked",()=>{
  const after=snapshot("speedball",equipped("striker","purple",13),13);
  assert.equal(changes(snapshot("speedball",{},0),after).length,0);
  assert.equal(changes(snapshot("speedball",{isoExplicitZero:true},0),after)[0].label,"ISO");
  const a=snapshot("speedball",equipped("striker","purple",13),13);
  const b=snapshot("speedball",equipped("striker","purple",13),18);
  assert.equal(changes(a,b)[0].label,"Déblocage ISO");
  assert.doesNotMatch(JSON.stringify(changes(a,b)),/ISO max/);
});
