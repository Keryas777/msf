import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import { convertCharacter } from "../scripts/lib/roster-r2-import.mjs";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const icons = JSON.parse(read("docs/data/iso-icons.json"));
const context = { URL, document: { currentScript: {src: "https://example.test/msf/iso-display.js?v=2"} } };
runInNewContext(read("docs/iso-display.js"), context);
const display = context.LoSPIsoDisplay;
const art = {striker:"ASSASSIN", raider:"GAMBLER", fortifier:"FORTIFY",
  skirmisher:"SKIRMISH", healer:"RESTORATION"};

test("twenty combinations use the shared catalogue and real local PNGs under a Pages path", () => {
  for (const [cls, name] of Object.entries(art)) {
    assert.equal(Object.keys(icons[cls]).length, 4);
    for (const [color, tier] of [["green",1],["blue",2],["purple",3],["orange",4]]) {
      const result = display.resolve({isoClass:cls, isoColor:color, isoClassLevel:15, isoMax:19},icons);
      assert.equal(result.tier,tier);
      assert.equal(result.level,5);
      assert.equal(result.availability,"available");
      if (tier === 4) {
        const name4 = "ICON_EXTRA_ABILITY_ISO8_" + name + "_4.png";
        assert.equal(result.url,"https://example.test/msf/assets/iso8/" + name4);
        const png = readFileSync(new URL("../docs/assets/iso8/" + name4, import.meta.url));
        assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
        assert.equal(png.readUInt32BE(16),128);
        assert.equal(png.readUInt32BE(20),128);
      } else {
        assert.match(result.url,/^https:\/\/assets\.marvelstrikeforce\.com\/imgs\//);
        assert.equal(result.url,icons[cls][color]);
      }
    }
  }
});

test("unknown and partial data never inherit a color or level from maximum progress", () => {
  for (const color of [null,undefined,"","unknown","constructor","__proto__","P9"]) {
    const value=display.resolve({isoClass:"raider",isoColor:color,isoMax:18},icons);
    assert.equal(value.tier,null);
    assert.equal(value.level,null);
    assert.equal(value.url,"");
    assert.equal(value.availability,"partial");
  }
  assert.equal(display.resolve({},icons).availability,"missing");
  assert.equal(display.resolve({isoClass:"unknown",isoColor:"orange"},icons).url,"");
  assert.equal(display.resolve({isoClass:"gambler",isoColor:"P4",isoClassLevel:"15"},icons).level,5);
  for (const level of [null,"",false,-1,1.5,"bad"]) {
    assert.equal(display.resolve({isoClass:"raider",isoColor:"orange",isoClassLevel:level},icons).level,null);
  }
  assert.equal(display.resolve({isoClass:"raider",isoColor:"orange"},{raider:{orange:"javascript:alert(1)"}}).url,"");
});

test("historical official URLs remain unchanged", () => {
  const values=Object.keys(art).flatMap(cls=>["green","blue","purple"].map(c=>icons[cls][c]));
  assert.equal(createHash("sha256").update(JSON.stringify(values)).digest("hex"),
    "ab3c433782820f0f9f562175e858af3452caa8ab5e409b295fdfdd0e013ec42f");
});

test("archived provider CSV retains active class and matrix independently of maximum", () => {
  const fixtures = [
    ["Hulk","orange,0,0,0,0,0,striker,15,15,15,15,15","striker",15],
    ["SpiderMan","orange,0,0,0,0,0,raider,15,15,15,15,15","raider",15],
    ["BladeMighty","orange,1,1,1,1,1,striker,16,16,16,16,16","striker",16],
    ["RachelColeAlves","orange,0,0,0,0,0,raider,15,15,15,15,15","raider",15],
    ["SpiderWomanJulia","orange,1,1,1,1,1,skirmisher,15,13,13,16,15","skirmisher",16],
    ["Crossbones","orange,1,1,1,1,1,raider,15,15,13,13,15","raider",15],
    ["Yellowjacket","orange,1,1,1,1,1,raider,15,13,13,15,15","raider",15]
  ];
  for (const [id,csv,cls,level] of fixtures) {
    const raw=convertCharacter({id,power:100,iso8:csv},{});
    const value=display.resolve(raw,icons);
    assert.equal(value.cls,cls,id);
    assert.equal(value.color,"orange",id);
    assert.equal(value.level,((level-1)%5)+1,id);
    assert.match(value.url,/\/_4\.png$|_4\.png$/);
  }
  const purple=convertCharacter({id:"Champion",power:100,
    iso8:"purple,4,4,4,4,4,raider,18,10,10,10,15"},{});
  assert.equal(display.resolve(purple,icons).color,"purple");
  assert.equal(display.resolve(purple,icons).level,5);
  assert.equal(purple.value.isoMax,18);
});
