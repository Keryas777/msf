import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { convertCharacter, convertAllianceRosters } from "../scripts/lib/roster-r2-import.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const context = {};
runInNewContext(read("docs/iso-display.js"), context);
const display = context.LoSPIsoDisplay;
const catalog = JSON.parse(read("docs/data/iso-icons.json"));
const classes = ["striker", "fortifier", "healer", "skirmisher", "raider"];

test("all equipped classes and tiers resolve without substituting green", () => {
  for (const cls of classes) {
    for (const [color, tier] of [["green",1],["blue",2],["purple",3],["orange",4]]) {
      const result = display.resolve({isoClass:cls,isoColor:color,isoMax:15}, catalog);
      assert.equal(result.tier,tier);
      const provisional = color === "orange" && !catalog[cls].orange;
      assert.equal(result.url,catalog[cls][color] || (provisional ? catalog[cls].purple : "") || "");
      assert.equal(result.approximate,Boolean(provisional && catalog[cls].purple));
    }
  }
  for (const color of [null,undefined,"","unknown",0,"constructor","__proto__"]) {
    const result = display.resolve({isoClass:"striker",isoColor:color,isoMax:15},catalog);
    assert.equal(result.tier,null);
    assert.equal(result.url,"");
  }
  assert.equal(display.normalizeColor("rouge"),"orange");
  assert.equal(display.normalizeColor("Violet"),"purple");
  assert.equal(display.resolve({isoClass:"unknown",isoColor:"orange"},catalog).url,"");
});

test("Scopely CSV retains matrix color and active class separately from maximum unlocked class", () => {
  const cases = [
    ["orange,0,0,0,0,0,striker,15,15,15,15,15","orange","striker",15,15],
    ["orange,1,1,1,1,1,skirmisher,15,15,15,16,15","orange","skirmisher",16,16],
    ["purple,4,4,4,4,4,striker,14,10,10,10,10","purple","striker",14,14],
    ["purple,4,4,4,4,4,raider,14,10,10,10,10","purple","raider",10,14],
    ["blue,4,4,4,4,4,healer,10,10,10,10,10","blue","healer",10,10]
  ];
  for (const [iso8,color,cls,active,max] of cases) {
    const result = convertCharacter({id:"Example",power:123,iso8},{});
    assert.equal(result.isoColor,color);
    assert.equal(result.isoClass,cls);
    assert.equal(result.isoClassLevel,active);
    assert.equal(result.value.isoMax,max);
    assert.equal(display.resolve(result,catalog).color,color);
  }
  const none = convertCharacter({id:"Example",power:123,iso8:"0"},{});
  assert.equal(none.isoClass,null);
  assert.equal(none.isoColor,"");
  assert.equal(convertCharacter({id:"Example",power:123,iso8:"invalid"},{}).isoColor,null);
});

test("projection updates stale colors and clears an explicitly unequipped class", () => {
  const old = [{player:"Example",playerKey:"example",chars:{hero:{power:1}},
    iso:{hero:{isoClass:"striker",isoColor:"green"}}}];
  const member = iso8 => [{name:"Example",characters:[{id:"Hero",power:123,iso8}]}];
  const first = convertAllianceRosters("zeus",member("orange,0,0,0,0,0,striker,15,15,15,15,15"),old,{});
  assert.equal(first[0].iso.hero.isoColor,"orange");
  assert.equal(first[0].iso.hero.isoClassLevel,15);
  const second = convertAllianceRosters("zeus",member("0"),first,{});
  assert.equal(second[0].iso.hero.isoClass,"");
  assert.equal(second[0].iso.hero.isoColor,"");
  assert.equal(Object.hasOwn(second[0].iso.hero,"isoClassLevel"),false);
});

test("all player views load the shared resolver before their consumers", () => {
  for (const page of ["joueur","index","iso","evolution","historique-personnages"]) {
    assert.match(read("docs/" + page + ".html"),/iso-display\.js/);
  }
  for (const file of ["joueur.js","iso.js","app.js"]) {
    assert.match(read("docs/" + file),/LoSPIsoDisplay/);
  }
  assert.doesNotMatch(read("docs/joueur.js"),/return "green";/);
  assert.doesNotMatch(read("docs/iso.js"),/return "green";/);
});

test("official orange art takes precedence over provisional recoloring", () => {
  const result = display.resolve({isoClass:"striker",isoColor:"orange"}, {
    striker:{orange:"verified-orange.png",purple:"purple.png"}
  });
  assert.equal(result.url,"verified-orange.png");
  assert.equal(result.approximate,false);
  assert.match(read("docs/iso-display.css"),/img\.isoTierArtwork--orange/);
});
