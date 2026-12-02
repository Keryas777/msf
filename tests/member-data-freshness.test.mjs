import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {updateAllianceFreshness} from "../scripts/lib/member-data-freshness.mjs";

test("source capture timestamps remain separate and scoped per alliance",()=>{
  const first=updateAllianceFreshness({version:1,alliances:{}},"zeus",{
    infosCapturedAt:"2026-12-01T16:05:00Z",
    compositionCapturedAt:"2026-12-01T16:05:00Z"});
  const second=updateAllianceFreshness(first,"kronos",{
    rostersCapturedAt:"2026-12-01T14:00:00Z"});
  assert.deepEqual(second.alliances.zeus,{
    infosCapturedAt:"2026-12-01T16:05:00Z",
    compositionCapturedAt:"2026-12-01T16:05:00Z"});
  assert.deepEqual(second.alliances.kronos,{rostersCapturedAt:"2026-12-01T14:00:00Z"});
});

test("metadata rejects publication timestamps and malformed source dates",()=>{
  assert.throws(()=>updateAllianceFreshness({version:1,alliances:{}},"zeus",{
    updatedAt:"2026-12-01T17:00:00Z"}),/Invalid member freshness update/);
  assert.throws(()=>updateAllianceFreshness({version:1,alliances:{}},"zeus",{
    infosCapturedAt:"publication time"}),/Invalid member source capture time/);
});

test("home freshness labels use per-alliance source captures, not merge publication time",async()=>{
  const html=await readFile(new URL("../docs/home.html",import.meta.url),"utf8");
  assert.match(html,/member-data-freshness[.]json/);
  assert.match(html,/infosCapturedAt/);
  assert.match(html,/rostersCapturedAt/);
  assert.match(html,/summarizeFreshness\(rows,\s*"infosCapturedAt",\s*"Infos"\)/);
  assert.match(html,/summarizeFreshness\(rows,\s*"rostersCapturedAt",\s*"Rosters"\)/);
  assert.doesNotMatch(html,/rosters-meta[.]json/);
});
