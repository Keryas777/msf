import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

function read(path) {
  return readFileSync(new URL("../" + path, import.meta.url), "utf8");
}

const context = { window: {} };
runInNewContext(read("docs/iso-display.js"), context.window);
runInNewContext(read("docs/evolution-visuals.js"), context);
const { abilityMaterial, isoVisual, awakenedMaterialUrl, officialAssetUrl } =
  context.window.LoSPEvolutionVisuals;
const icons = JSON.parse(read("docs/data/iso-icons.json"));

test("material icon follows actual basic/special/ultimate/passive level grids", () => {
  const tiers = {
    "Capacité Basique": [null, null, "T1", "T1", "T2", "T2", "T3", "T4"],
    "Capacité Spéciale": [null, null, "T1", "T2", "T2", "T3", "T3", "T4"],
    "Capacité Ultime": [null, null, "T1", "T2", "T2", "T3", "T3", "T4"],
    "Capacité Passive": [null, null, "T2", "T3", "T3", "T4"],
  };
  for (const [label, expected] of Object.entries(tiers)) {
    for (let level = 0; level < expected.length; level++) {
      const material = abilityMaterial(label, String(level));
      assert.equal(material?.tier || null, expected[level], label + " at " + level);
      if (material) assert.equal(officialAssetUrl(material.url), true);
    }
  }
  assert.match(abilityMaterial("Capacité Basique", "7").url, /ORANGE_ABILITY_MAT/);
  assert.match(abilityMaterial("Capacité Passive", "5").url, /ORANGE_ABILITY_MAT/);
});

test("awakened levels are character-specific and never substituted with an ordinary material", () => {
  for (const label of ["Capacité Basique", "Capacité Spéciale", "Capacité Ultime"]) {
    const material = abilityMaterial(label, 8);
    assert.equal(material.awakened, true);
    assert.equal(material.url, null);
  }
  assert.equal(abilityMaterial("Capacité Passive", 6).awakened, true);
  assert.equal(abilityMaterial("Capacité Basique", 9), null);
  assert.equal(abilityMaterial("Capacité Passive", 7), null);
  assert.equal(abilityMaterial("Capacité Basique", "—"), null);
  assert.equal(abilityMaterial("Puissance", 7), null);
});

test("ISO uses the reported color and class without deriving a tier from maximum progress", () => {
  for (const [color, tier] of [["green", 1], ["blue", 2], ["purple", 3], ["orange", 4]]) {
    const visual = isoVisual({isoClass: "raider", isoColor: color, isoMax: 15}, icons);
    assert.equal(visual.color, color);
    const provisional = color === "orange" && !icons.raider.orange;
    assert.equal(visual.url, icons.raider[color] || (provisional ? icons.raider.purple : null));
    assert.equal(visual.approximate, Boolean(provisional && icons.raider.purple));
    assert.equal(visual.label, "T" + tier + " · " +
      ({green:"vert",blue:"bleu",purple:"violet",orange:"orange"})[color]);
    assert.match(visual.description, /Fantassin/);
  }
  assert.equal(isoVisual({isoClass: "striker", isoMax: 18}, icons), null);
  const missing = isoVisual({isoClass: "unknown", isoColor: "orange"}, icons);
  assert.equal(missing.url, null);
  assert.equal(missing.label, "T4 · orange");
});

test("awakened materials resolve only a matching character/type and safe official image", () => {
  const url = "https://assets.marvelstrikeforce.com/imgs/ICON_ABILITY_MATERIAL_UNIQUE_ABILITY_MAT_ARCHANGEL_PASSIVE_85673e31.png";
  const materials = [
    { characterId: "ARCHANGEL", abilityType: "PASSIVE", iconUrl: url },
    { characterId: "ARCHANGEL", abilityType: "ULTIMATE", iconUrl: "https://evil.example/bad.png" },
  ];
  assert.equal(awakenedMaterialUrl(materials, "Archangel", "passive"), url);
  assert.equal(awakenedMaterialUrl(materials, "SpiderMan", "passive"), null);
  assert.equal(awakenedMaterialUrl(materials, "Archangel", "ultimate"), null);
  assert.equal(officialAssetUrl("javascript:alert(1)"), false);
});

test("Evolution loads visuals before renderer and keeps snapshot comparison labels intact", () => {
  const html = read("docs/evolution.html");
  assert.ok(html.indexOf("evolution-visuals.js?v=3") < html.indexOf("evolution.js?v="));
  const source = read("docs/evolution.js");
  assert.match(source, /renderIsoValue\(newValue, card\.isoAfter, change\.newValue\)/);
  assert.match(source, /renderAbilityMaterial\(newValue, change, card, awakenedSlots\)/);
  assert.match(source, /generation !== compareGeneration/);
  assert.match(source, /fetchJson\(FILES\.isoIcons\)\.catch/);
});
