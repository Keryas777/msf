import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.env.CODEX_SEMANTIC_CANDIDATE;
if (!root) throw new Error("CODEX_SEMANTIC_CANDIDATE required");
const read = p => JSON.parse(readFileSync(p, "utf8"));
const manifest = read(join(root, "manifest.json"));
const generation = join(root, manifest.currentPath);
const character = id => read(join(generation, "characters", id + ".json"));
const destroyer = character("Destroyer");
assert.deepEqual(destroyer.abilities.map(a => a.name), ["Explosion de visière", "Armure enchantée"]);
assert.deepEqual(destroyer.abilities.map(a => Number(a.maxLevel)), [7, 5]);
const active = destroyer.abilities[0];
const ready = active.operations.find(o => o.effect?.sourceName === "AssistNow");
assert.equal(ready.target, "un allié cosmique aléatoire");
assert.equal(ready.metrics.find(m => m.key === "chancePct").value, 100);
assert.deepEqual(ready.metrics.find(m => m.key === "chancePctProgression").value, [0, 0, 0, 100]);
const passive = destroyer.abilities[1];
const items = passive.presentation.playerPhases.flatMap(p => p.playerItems);
assert.ok(items.some(i => i.triggerContext?.label === "À la mort d’un allié"));
assert.ok(items.some(i => i.triggerContext?.label === "Au tour d’un ennemi" && /5 %/.test(i.text)
  && i.triggerContext.modes.includes("Guerre") && i.triggerContext.modes.includes("Épreuve")));
for (const threshold of [75, 25]) {
  assert.ok(items.some(i => i.triggerContext?.label === `Au premier passage sous ${threshold} % de vie`));
}
assert.ok(items.some(i => i.internalMarker));
const mechanic = read(join(generation, "mechanics", "action-assist.json"));
const decrease = mechanic.facets.find(f => f.id === "assist_decrease");
const echo = decrease.pages.flatMap(p => read(join(generation, p.path)).records).filter(r => r.characterId === "Echo");
assert.equal(echo.length, 1);
const variations = echo[0].occurrences;
assert.equal(variations.length, 2);
for (const op of variations) {
  assert.deepEqual(op.metrics.find(m => m.key === "deltaProgression").value, [0, -50, -50, -100, -100]);
  assert.match(op.conditions.join(" "), /Aveuglement/);
}
assert.equal(mechanic.facets.length, 6);
assert.ok(mechanic.facets.some(f => f.id === "assist_decrease"));
assert.ok(!character("PVE_Boss_Destroyer").character.playable);
console.log("Codex semantic corpus passed");
