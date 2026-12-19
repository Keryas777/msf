import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import * as calendar from "../docs/event-calendar.js";

const fixture=JSON.parse(readFileSync(new URL("./fixtures/event-calendar-20261219.json",import.meta.url)));
const now=Date.parse(fixture.comparisonAt),stamp=new Date(now).toISOString();
const eligibility=calendar.readEventEligibility({version:1,source:"scopely-player-events",scope:"player-events",
  status:"complete",observedAt:stamp,catalogUpdatedAt:stamp,eligibleEventIds:fixture.eligibleEventIds},
  {now,catalogUpdatedAt:stamp});
test("classic objectives and calendar use the same validated selection",()=>{
  const script=readFileSync(new URL("../docs/evenements.js",import.meta.url),"utf8")
    .replace(/^import .*?;\n/,"")
    .replace("  if(document.readyState==='loading')",
      "  globalThis.audit=(events,context,reference)=>{state.events=events;state.eligibility=context;state.eligibleEventIds=context.ids;return objectiveEntries(reference);};\n  if(document.readyState==='loading')");
  const context={calendar,document:{readyState:"loading",addEventListener(){}},Date,Intl};
  runInNewContext(script,context);
  assert.equal(typeof context.audit,"function");
  const items=context.audit(fixture.events,eligibility,now);
  assert.equal(items.length,80);
  const selection=calendar.selectCalendar({catalog:fixture.events,eligibility,now,mode:"current"});
  assert.deepEqual(Object.fromEntries(Object.entries(selection.groups).map(([k,v])=>[k,v.length])),
    {phases:7,command:2,events:5});
  const ids=new Set(selection.objectiveEvents.map(event=>event.id));
  assert.ok(items.every(item=>ids.has(item.event.id)));
});
