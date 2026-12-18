import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateDimension } from "../docs/dd-ranking-engine.mjs";
const read = p => JSON.parse(readFileSync(p, "utf8"));
const candidate = read(process.env.CODEX_CATALOGUE_DD);
const previous = read("docs/data/dd-character-traits.json");
const dimension = read("docs/data/dark-dimensions.json").dimensions.find(d => d.id === "insanity_limbo");
dimension.nodes = dimension.nodes.filter(n => n.id === "D2");
assert.equal(dimension.nodes.length, 1);
const ids = ["Destroyer", "AdamWarlock", "AmericaChavez", "Annihilus", "Azazel"];
const roster = {chars: Object.fromEntries(ids.map(id => [id, {isoMax: 18}]))};
const evaluate = file => evaluateDimension({dimension, roster,
  catalog: ids.map(id => ({id, nameKey: id, tags: file.characters[id] || null}))}).nodeStates[0].state;
assert.equal(evaluate(previous), "unknown");
assert.equal(evaluate(candidate), "true");
assert.deepEqual(candidate.characters.Destroyer, ["Asgard","Brawler","Cosmic","Mystic","SPB_05_Omega","Villain"]);
console.log("Limbo D2 : unknown → true ; traits et appartenance événementielle conservés.");
