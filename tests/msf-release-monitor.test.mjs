import test from "node:test";
import assert from "node:assert/strict";
import { takeSnapshot, advance } from "../scripts/update-msf-release-history.mjs";

const timestamp = "2026-10-18T15:00:00Z";
const makeSources = () => {
  const catalog = [];
  const combat = { Data: {} };
  for (let n = 0; n < 105; n++) {
    const id = "Hero" + n;
    catalog.push({ id, player_Character: n < 100 });
    combat.Data[id] = {
      traits: ["Hero", "Global", "Skill"],
      basic: { actions: [{ action: "attack", amount: n }] },
      special: { actions: [{ action: "heal", amount: n }] },
      passive: { actions: [] },
      ultimate: { actions: [] },
      global_stats: []
    };
  }
  return { catalog, combat };
};
const makeHistory = () => ({
  years: {
    2025: { status: "partial", auditedThrough: "2025-09-30", individualReleases: [], teamEvents: [] },
    2026: {
      status: "partial", auditedThrough: "2026-10-05",
      individualReleases: [], teamEvents: [], validation: { distinctPlayableReleaseCount: 0 }
    }
  }
});
const bootstrap = (sources = makeSources(), history = makeHistory()) => {
  const data = takeSnapshot(sources.catalog, sources.combat);
  const result = advance(history, null, data, timestamp);
  return { sources, history, data, state: result.state, result };
};

test("bootstrap anchors snapshot without backfilling 100 pre-existing players", () => {
  const { result, history, state } = bootstrap();
  assert.equal(result.summary.baseline, true);
  assert.equal(state.trackingStartedAt, timestamp);
  assert.equal(history.years["2026"].individualReleases.length, 0);
  assert.equal(history.years["2026"].teamEvents.length, 0);
});

test("true transition is observed; false PVE/NPC and already released IDs excluded", () => {
  const { sources, history, state } = bootstrap();
  sources.catalog[100].player_Character = true;
  sources.combat.Data.Hero101.traits.push("PVE");
  const next = takeSnapshot(sources.catalog, sources.combat);
  const original2025 = JSON.stringify(history.years["2025"]);
  const result = advance(history, state, next, "2026-10-19T08:00:00Z");
  assert.deepEqual(result.summary.releases, []);
  assert.equal(result.state.pendingReleases.Hero100.status, "awaiting_release_evidence");
  assert.equal(history.years["2026"].individualReleases.length, 0);
  assert.equal(history.years["2026"].auditedThrough, "2026-10-05");
  assert.equal(JSON.stringify(history.years["2025"]), original2025);
  const again = advance(history, result.state, next, "2026-10-20T08:00:00Z");
  assert.deepEqual(again.summary.releases, []);
  assert.equal(history.years["2026"].individualReleases.length, 0);
  assert.equal(again.state.pendingReleases.Hero100.firstObservedAt, "2026-10-19T08:00:00Z");
});

test("confirmed historical release is not imported again on new catalog transition", () => {
  const { sources, history, state } = bootstrap();
  history.years["2025"].individualReleases.push({ characterId: "Hero100", month: "2025-05" });
  sources.catalog[100].player_Character = true;
  const r = advance(history, state, takeSnapshot(sources.catalog, sources.combat), "2026-10-19T08:00:00Z");
  assert.deepEqual(r.summary.releases, []);
});

test("meaningful kit change becomes individual rework, tiny change only candidate", () => {
  const { sources, history, state } = bootstrap();
  sources.combat.Data.Hero1.basic.actions[0].amount = 999;
  sources.combat.Data.Hero2.basic.actions[0].amount = 999;
  sources.combat.Data.Hero2.global_stats = [{ stat: "max_hp_pct", delta: 100 }];
  const r = advance(history, state, takeSnapshot(sources.catalog, sources.combat), "2026-10-19T08:00:00Z");
  assert.deepEqual(r.summary.reworks, ["Hero2"]);
  assert.equal(history.years["2026"].individualReworks[0].characterId, "Hero2");
  assert.equal(r.summary.candidates[0].characterId, "Hero1");
  assert.equal(history.years["2026"].validation.distinctReworkedCharacterCount, 1);
});

test("new coherent team trait creates a single team event and assigns new recruit once", () => {
  const { sources, history, state } = bootstrap();
  for (let n = 95; n <= 100; n++) sources.combat.Data["Hero" + n].traits.push("AlphaGuard");
  sources.catalog[100].player_Character = true;
  const r = advance(history, state, takeSnapshot(sources.catalog, sources.combat), "2026-10-19T08:00:00Z");
  assert.deepEqual(r.summary.teams, []);
  assert.equal(history.years["2026"].teamEvents.length, 0);
  assert.equal(r.state.pendingTeams.AlphaGuard.status, "awaiting_team_evidence");
  assert.ok(r.state.pendingReleases.Hero100);
});

test("one recruit joining existing faction is not an invented new team", () => {
  const { sources, history, state } = bootstrap();
  for (let n = 0; n < 5; n++) sources.combat.Data["Hero" + n].traits.push("AlphaGuard");
  const older = takeSnapshot(sources.catalog, sources.combat);
  const initial = advance(history, null, older, timestamp);
  sources.catalog[100].player_Character = true;
  sources.combat.Data.Hero100.traits.push("AlphaGuard");
  const r = advance(history, initial.state, takeSnapshot(sources.catalog, sources.combat), "2026-10-19T08:00:00Z");
  assert.deepEqual(r.summary.teams, []);
  assert.deepEqual(r.summary.releases, []);
  assert.ok(r.state.pendingReleases.Hero100);
});

test("fail closed on suspicious catalog shrink and invalid identifiers", () => {
  const { sources, history, state } = bootstrap();
  sources.catalog = sources.catalog.slice(0, 50);
  assert.throws(() => advance(history, state, takeSnapshot(sources.catalog, sources.combat), "2026-10-19T08:00:00Z"), /Incomplete|shrank/);
  sources.catalog[0].id = "../../danger";
  assert.throws(() => takeSnapshot(sources.catalog, sources.combat), /Invalid/);
});

test("temporary mass loss of player_Character metadata never overwrites the baseline", () => {
  const { sources, history, state } = bootstrap();
  for (let n = 0; n < 50; n++) sources.catalog[n].player_Character = false;
  assert.throws(
    () => advance(history, state, takeSnapshot(sources.catalog, sources.combat), "2026-10-19T08:00:00Z"),
    /Playable catalog unexpectedly shrank/
  );
  assert.equal(history.years["2026"].teamEvents.length, 0);
});

test("year rollover creates only future partial year", () => {
  const { sources, history, state } = bootstrap();
  sources.catalog[100].player_Character = true;
  const frozen = JSON.stringify(history.years["2026"]);
  const result=advance(history, state, takeSnapshot(sources.catalog, sources.combat), "2027-01-02T08:00:00Z");
  assert.equal(JSON.stringify(history.years["2026"]), frozen);
  assert.equal(history.years["2027"], undefined);
  assert.equal(result.state.pendingReleases.Hero100.firstObservedAt, "2027-01-02T08:00:00Z");
});

test("scheduled character already present at baseline is not counted early, then lands once", () => {
  const { sources, history, state } = bootstrap();
  const future = [{
    releaseAt: "2026-10-19T21:00:00Z",
    sourceTrait: "Nightreaver",
    teamEvent: {
      month: "2026-10", teamId: "nightreavers-2026-10", label: "Nightreavers",
      kind: "team", members: ["Hero0", "Hero1", "Hero2"], core: ["Hero0", "Hero1", "Hero2"],
      newCharacterIds: ["Hero0"], existingCharacterIds: ["Hero1", "Hero2"],
      reworkedCharacterIds: ["Hero1", "Hero2"], characterReleases: [{ characterId: "Hero0", date: "2026-10-19" }],
      reworks: [{ characterId: "Hero1", month: "2026-10" }, { characterId: "Hero2", month: "2026-10" }]
    },
    sources: [{ id: "official-blog", title: "Official announcement", url: "https://example.org/blog" }]
  }];
  for (let n = 0; n < 3; n++) sources.combat.Data["Hero" + n].traits.push("Nightreaver");
  const current = takeSnapshot(sources.catalog, sources.combat);
  const historical = JSON.stringify(history.years["2025"]);
  let before = advance(history, state, current, "2026-10-19T20:59:59Z", future);
  assert.deepEqual(before.summary.scheduled, []);
  assert.equal(history.years["2026"].teamEvents.length, 0);
  const onTime = advance(history, before.state, current, "2026-10-19T21:00:00Z", future);
  assert.deepEqual(onTime.summary.scheduled, ["nightreavers-2026-10"]);
  assert.equal(history.years["2026"].teamEvents.length, 1);
  assert.deepEqual(history.years["2026"].teamEvents[0].newCharacterIds, ["Hero0"]);
  assert.equal(history.years["2026"].validation.distinctPlayableReleaseCount, 1);
  assert.equal(history.years["2026"].validation.distinctReworkedCharacterCount, 2);
  assert.equal(history.years["2026"].auditedThrough, "2026-10-05");
  assert.equal(JSON.stringify(history.years["2025"]), historical);
  const second = advance(history, onTime.state, current, "2026-10-20T09:37:00Z", future);
  assert.deepEqual(second.summary.scheduled, []);
  assert.equal(history.years["2026"].teamEvents.length, 1);
});

test("scheduled promotion works even on first monitor run after unlock", () => {
  const sources = makeSources();
  for (let n = 0; n < 3; n++) sources.combat.Data["Hero" + n].traits.push("Nightreaver");
  const schedule = [{
    releaseAt: "2026-10-19T21:00:00Z", sourceTrait: "Nightreaver",
    teamEvent: {
      month: "2026-10", teamId: "nightreavers-2026-10", members: ["Hero0", "Hero1", "Hero2"],
      newCharacterIds: ["Hero0"], reworkedCharacterIds: ["Hero1", "Hero2"]
    },
    sources: [{id: "blog",title: "Announcement",url:"https://example.org"}]
  }];
  const history = makeHistory();
  const result = advance(history, null, takeSnapshot(sources.catalog,sources.combat), "2026-10-20T01:00:00Z", schedule);
  assert.equal(result.summary.baseline, true);
  assert.deepEqual(result.summary.scheduled, ["nightreavers-2026-10"]);
  assert.equal(history.years["2026"].teamEvents.length, 1);
});

test("scheduled rollout refuses nonplayable unit and previously counted recruits", () => {
  const { sources, history, state } = bootstrap();
  for (let n = 0; n < 3; n++) sources.combat.Data["Hero" + n].traits.push("Nightreaver");
  const schedule = [{
    releaseAt:"2026-10-19T21:00:00Z",sourceTrait:"Nightreaver",
    teamEvent:{teamId:"nightreavers",members:["Hero0","Hero1","Hero2"],newCharacterIds:["Hero0"],reworkedCharacterIds:["Hero1","Hero2"]},
    sources:[{id:"source",url:"https://example.org",title:"Source"}]
  }];
  sources.catalog[0].player_Character = false;
  assert.throws(() => advance(history,state,takeSnapshot(sources.catalog,sources.combat),"2026-10-20T09:37:00Z",schedule),/conflicts with playable/);
  sources.catalog[0].player_Character = true;
  history.years["2025"].individualReleases.push({characterId:"Hero0",month:"2025-07"});
  assert.throws(() => advance(history,state,takeSnapshot(sources.catalog,sources.combat),"2026-10-20T09:37:00Z",schedule),/already counted/);
});

test("nightreavers announced release is immediately part of the chronology without a scheduled duplicate", async () => {
  const fs = await import("node:fs/promises");
  const read = async relative => JSON.parse(await fs.readFile(new URL(relative, import.meta.url), "utf8"));
  const [history, schedule] = await Promise.all([
    read("../docs/data/msf-release-history.json"),
    read("../data/msf-release-monitor/scheduled-events.json")
  ]);
  const year = history.years["2026"];
  const entries = year.teamEvents.filter(event => event.teamId === "nightreavers-2026-10");
  assert.equal(entries.length, 1);
  const team = entries[0];
  assert.equal(team.date, "2026-10-19");
  assert.deepEqual(team.members, ["Dracula", "Morbius", "Oath"]);
  assert.deepEqual(team.newCharacterIds, ["Dracula"]);
  assert.deepEqual(team.reworkedCharacterIds, ["Morbius", "Oath"]);
  assert.equal(team.characterReleases[0].date, "2026-10-19");
  assert.equal(team.characterReleases[0].releaseStatus, "announced");
  assert.equal(year.auditedThrough, "2026-10-05");
  assert.equal(schedule.events.filter(event => event.id === "nightreavers-2026-10").length, 0);
  for (const id of team.sourceIds) assert.ok(year.sources.some(source => source.id === id));
  const allReleases = [
    ...(year.individualReleases || []).map(event => event.characterId),
    ...year.teamEvents.flatMap(event => event.newCharacterIds || [])
  ];
  assert.equal(allReleases.filter(id => id === "Dracula").length, 1);
});

test("A.I. Avengers recruits are recorded exactly once with sourced first availability", async () => {
  const fs = await import("node:fs/promises");
  const read = async relative => JSON.parse(await fs.readFile(new URL(relative, import.meta.url), "utf8"));
  const [history, catalog, state] = await Promise.all([
    read("../docs/data/msf-release-history.json"),
    read("../docs/data/msf-characters.json"),
    read("../data/msf-release-monitor/state.json")
  ]);
  const year = history.years["2026"];
  const teams = year.teamEvents.filter(event => event.teamId === "ai-avengers-2026-10-44");
  assert.equal(teams.length, 1);
  const team = teams[0];
  assert.equal(team.formationStatus, "complete");
  assert.deepEqual(team.members, ["Ultron", "Vision", "Jocasta", "HumanTorchJim", "HawkeyeRobot"]);
  assert.deepEqual(team.reworkedCharacterIds, ["Ultron", "Vision"]);
  assert.deepEqual(team.newCharacterIds, ["Jocasta", "HumanTorchJim", "HawkeyeRobot"]);
  assert.deepEqual(team.announcedNext, []);
  assert.deepEqual(
    Object.fromEntries(team.characterReleases.map(({ characterId, date }) => [characterId, date])),
    { Jocasta: "2026-10-09", HumanTorchJim: "2026-10-09", HawkeyeRobot: "2026-10-29" }
  );
  const sources = new Set(year.sources.map(item => item.id));
  for (const item of team.characterReleases) {
    assert.ok(item.sourceIds.every(id => sources.has(id)), "missing release source: " + item.characterId);
    assert.equal(catalog.find(entry => entry.id === item.characterId)?.player_Character, true);
    assert.equal(state.characters[item.characterId]?.playable, true);
  }
  const releases = Object.values(history.years).flatMap(entry => [
    ...(entry.individualReleases || []).map(item => item.characterId),
    ...(entry.teamEvents || []).flatMap(item => item.newCharacterIds || [])
  ]);
  for (const id of team.newCharacterIds) {
    assert.equal(releases.filter(item => item === id).length, 1, id + " is not uniquely released");
  }
  assert.equal(year.validation.teamEventNewCharacterCount,
    year.teamEvents.reduce((sum, event) => sum + (event.newCharacterIds || []).length, 0));
  assert.equal(year.validation.distinctPlayableReleaseCount,
    new Set(releases.filter(id =>
      year.individualReleases.some(item => item.characterId === id) ||
      year.teamEvents.some(event => (event.newCharacterIds || []).includes(id))
    )).size);
});


test("late combat data and already tracked missing releases remain pending until evidenced",()=>{
  const {sources,history,state}=bootstrap();
  sources.catalog.push({id:"LateHero",player_Character:true});
  let r=advance(history,state,takeSnapshot(sources.catalog,sources.combat),"2026-10-19T08:00:00Z");
  assert.equal(r.state.pendingReleases?.LateHero,undefined);
  sources.combat.Data.LateHero={traits:["Hero"],basic:[]};
  r=advance(history,r.state,takeSnapshot(sources.catalog,sources.combat),"2026-10-20T08:00:00Z");
  assert.ok(r.state.pendingReleases.LateHero);
  const first=r.state.pendingReleases.LateHero.firstObservedAt;
  const again=advance(history,r.state,takeSnapshot(sources.catalog,sources.combat),"2026-10-21T08:00:00Z");
  assert.equal(again.state.pendingReleases.LateHero.firstObservedAt,first);
  assert.equal(history.years["2026"].individualReleases.length,0);
  assert.ok(again.state.pendingReleases.Hero0);
});

test("incomplete source retains old fingerprints and does not invent a release",()=>{
  const {sources,history,state}=bootstrap();
  delete sources.combat.Data.Hero1;
  const r=advance(history,state,takeSnapshot(sources.catalog,sources.combat),"2026-10-19T08:00:00Z");
  assert.deepEqual(r.state.characters.Hero1,state.characters.Hero1);
  assert.equal(history.years["2026"].individualReleases.length,0);
});
