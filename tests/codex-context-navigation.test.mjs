import test from "node:test";
import assert from "node:assert/strict";
import { buildCodexHref, parseRoute, filterMechanicResults } from "../docs/codex-core.js";

test("context links round trip and can be removed", () => {
  const href = buildCodexHref({ view: "mechanic", id: "action-turn-meter",
    operation: "turn_meter_increase", filters: { character: "Destroyer", ability: "abl_1", characterQuery: "Destructeur" } });
  const route = parseRoute(href.split("?")[1]);
  assert.equal(route.filters.character, "Destroyer");
  assert.equal(route.filters.ability, "abl_1");
  const rows = [{ characterId: "Destroyer", characterName: "Destructeur", abilityId: "abl_1", playable: true },
    { characterId: "Echo", characterName: "Echo", abilityId: "abl_2", playable: true }];
  assert.equal(filterMechanicResults(rows, route.filters).length, 1);
  assert.equal(filterMechanicResults(rows, { ...route.filters, character: "", ability: "", characterQuery: "" }).length, 2);
});
