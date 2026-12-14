import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=file=>readFile(new URL("../docs/"+file,import.meta.url),"utf8");

test("every browser roster consumer is switched off the consolidated roster file",async()=>{
  const scripts=["app.js","iso.js","joueur.js","evolution.js",
    "war-attack-checker.js","war-counters.js",
    "historique-personnages-profile.js","alliance-data.js"];
  for(const file of scripts) {
    const code=await read(file);
    assert.doesNotMatch(code,/fetchJson\(FILES\.rosters\)/,file);
    assert.doesNotMatch(code,/fetchData\("rosters\.json"\)/,file);
    assert.doesNotMatch(code,/publicJson\("rosters"\)/,file);
    assert.doesNotMatch(code,/\.\/data\/rosters\.json/,file);
  }
});
test("each page installs the shared roster reader before its consumers",async()=>{
  for(const page of ["index","iso","joueur","evolution",
    "war-attack-checker","historique-personnages"]){
    const html=await read(page+".html");
    assert.ok(html.includes("roster-loader.js"),page);
    const consumer=page==="index"?"alliance-data.js":
      page==="historique-personnages"?"historique-personnages-profile.js":
      page==="war-attack-checker"?"war-attack-checker.js":
      page==="evolution"?"evolution.js":
      page==="joueur"?"joueur.js":"alliance-data.js";
    assert.ok(html.indexOf("roster-loader.js")<html.indexOf(consumer),page);
  }
});
test("mono-alliance viewers use the current authorized selection",async()=>{
  const iso=await read("iso.js");
  const player=await read("joueur.js");
  const attack=await read("war-attack-checker.js");
  const evolution=await read("evolution.js");
  for(const [file,code] of [["iso",iso],["joueur",player],
      ["war-attack-checker",attack],["evolution",evolution]]){
    assert.match(code,/LoSPRosterLoader\.load\(/,file);
  }
  assert.match(attack,/allianceKey\(allianceSelect\?\.value\) \+ ":" \+ normalizeKey\(player\)/);
  assert.match(iso,/ROSTER_ISO_MAP\.set\(pKey, out\)/);
  assert.match(player,/generation !== selectedRosterGeneration/);
});
test("multi-alliance ranking loads only the permitted subset and preserves player identities",async()=>{
  const shared=await read("alliance-data.js");
  const team=await read("app.js");
  const profile=await read("historique-personnages-profile.js");
  assert.match(shared,/rosterAlliances=null/);
  assert.match(shared,/LoSPRosterLoader\.loadMany\(rosterKeys\)/);
  assert.match(team,/rosterIdentity\(r\.alliance, r\.player\)/);
  assert.match(profile,/LoSPRosterLoader\.loadMany\(/);
  assert.match(profile,/state\.alliances\.map\(a => a\.key\)/);
});

test("Fiche joueur starts Discord auth before loading private guest profile data",async()=>{
  const html=await read("joueur.html");
  const head=html.slice(0,html.indexOf("</head>"));
  const guard=head.match(/<script src="\.\/auth-guard\.js\?v=\d+"><\/script>/);
  assert.ok(guard,"the auth guard must be a synchronous head script");
  assert.match(head.slice(0,guard.index),/html\.authChecking body/);
  assert.match(head.slice(0,guard.index),/document\.documentElement\.classList\.add\("authChecking"\)/);
  for(const file of ["roster-loader.js","alliance-data.js","joueur.js"]){
    assert.ok(html.indexOf(file)>guard.index,file+" must run after the auth guard");
  }
  const auth=await read("auth-guard.js");
  assert.match(auth,/window\.LoSP_AUTH_READY = new Promise/);
  assert.match(auth,/window\.LoSPAccess = Object\.freeze/);
  const player=await read("joueur.js");
  assert.match(player,/if \(window\.LoSP_AUTH_READY\) await window\.LoSP_AUTH_READY/);
  assert.match(player,/state\.joueurs\.push\(\{player:row\.player,alliance:row\.alliance\}\)/);
  assert.match(player,/renderPlayerOptions\(\);\s*renderAll\(\)/);
});

test("player identity omits the placeholder dot for alliances without an emoji",async()=>{
  const code=await read("joueur.js");
  const match=code.match(/function getAllianceEmoji\(value\) \{([\s\S]*?)\n  \}/);
  assert.ok(match,"player alliance emoji helper must remain present");
  assert.match(match[1],/getAllianceMeta\(value\)\?\.emoji \|\| ""/);
  assert.doesNotMatch(match[1],/["']•["']/);
  const html=await read("joueur.html");
  const version=html.match(/<script src="\.\/joueur\.js\?v=(\d+)" defer><\/script>/);
  assert.ok(version&&Number(version[1])>=7,"player script must retain the emoji fix cache version or newer");
});
