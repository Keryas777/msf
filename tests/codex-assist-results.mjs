import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { filterMechanicResults, prepareSearchRecords, rankSearchRecords } from "../docs/codex-core.js";

const root = process.env.CODEX_ASSIST_CANDIDATE;
if (!root) throw new Error("CODEX_ASSIST_CANDIDATE required");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const gen = resolve(root, read(resolve(root, "manifest.json")).currentPath);
const mechanic = read(resolve(gen, "mechanics/action-assist.json"));
const search = prepareSearchRecords(read(resolve(gen, "search.json")).records);
const report = {};
for (const query of ["Appui", "Appuis", "Appui prêt"]) {
  const hits = rankSearchRecords(search, query);
  const related = hits.filter(r => ["action-assist", "assist-now"].includes(r.id));
  assert.ok(related.some(r => r.id === (query === "Appui prêt" ? "assist-now" : "action-assist")), query);
  report[query] = related.map(r => ({ id: r.id, operation: r.operation || null }));
}
for (const facet of mechanic.facets) {
  const rows = facet.pages.flatMap(p => read(resolve(gen, p.path)).records);
  assert.equal(rows.reduce((n, r) => n + r.occurrenceCount, 0), facet.occurrenceCount);
  assert.equal(new Set(rows.map(r => r.characterId)).size, facet.characterCount);
  assert.equal(filterMechanicResults(rows, { playable: false }).length, rows.length);
  const playable = filterMechanicResults(rows, { playable: true });
  assert.ok(playable.every(r => r.playable));
  for (const r of rows) {
    assert.ok(r.characterId && r.status && r.occurrences.length);
    if (!r.abilityId) assert.equal(r.abilityName, null);
    for (const op of r.occurrences) {
      if (!op.assist) continue;
      const src = op.assist.sourceEntry;
      if (["increase", "decrease"].includes(op.assist.type)) {
        const values = Array.isArray(src.delta) ? src.delta : [src.delta];
        const metric = op.metrics.find(m => m.key === "deltaProgression");
        if (values.length > 1) assert.deepEqual(metric?.value, values);
        assert.ok(values.every(v => op.assist.type === "increase" ? v >= 0 : v <= 0));
        if (src.apply_if) assert.ok(op.conditions.length);
      }
    }
  }
  report[facet.id] = { entities: facet.characterCount, records: rows.length,
    playableRecords: playable.length, unassociatedRecords: rows.filter(r => !r.abilityId).length,
    characterIds: [...new Set(rows.map(r => r.characterId))].sort() };
}
assert.equal(report.assist_increase.entities, 17);
assert.equal(report.assist_decrease.entities, 27);
assert.ok(mechanic.relatedMechanics.some(m => m.id === "assist-now"));
assert.ok(read(resolve(gen, "mechanics/assist-now.json")).relatedMechanics.some(m => m.id === "action-assist"));
if (process.env.CODEX_ASSIST_EVIDENCE) writeFileSync(resolve(process.env.CODEX_ASSIST_EVIDENCE, "results-audit.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
