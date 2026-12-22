// scripts/merge-rosters.mjs
// Fusionne les rosters par alliance :
// - docs/data/rosters_zeus.json
// - docs/data/rosters_<alliance>.json
//
// vers docs/data/rosters.json

import fs from "node:fs/promises";
import path from "node:path";
const DATA_DIR = process.env.DATA_DIR || "docs/data";
const OUT_FILE = process.env.OUT_FILE || path.join(DATA_DIR, "rosters.json");
const DRY_RUN = process.env.DRY_RUN === "1";

// Use exact canonical file keys (including ENDGAME hyphens). The general
// alliance lookup normalizer intentionally strips separators for aliases,
// but a roster file path must not lose its registered source key.
const registry = JSON.parse(await fs.readFile(
  new URL("../docs/data/alliances.json", import.meta.url), "utf8"));
const SOURCES = registry.filter(a=>a&&a.active!==false&&
  typeof a.key==="string"&&/^[a-z][a-z0-9-]{1,63}$/.test(a.key))
  .map(({key})=>({key,file:path.join(DATA_DIR,`rosters_${key}.json`)}));

function normalizeKey(s) {
  return (s ?? "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "")
    .replace(/[-_]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function toInt(x) {
  const n = Number(x);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

// Ability levels are optional. Never replace missing levels with zero.
// Highest-power record wins; ties retain the highest valid observed level.
function mergeAbilityLevels(previous, incoming, preferIncoming) {
  const prior = previous?.abilities && typeof previous.abilities === "object"
    && !Array.isArray(previous.abilities) ? previous.abilities : {};
  const source = incoming?.abilities && typeof incoming.abilities === "object"
    && !Array.isArray(incoming.abilities) ? incoming.abilities : {};
  const abilities = {};
  const valid = x => Number.isSafeInteger(x) && x >= 0;
  for (const kind of ["basic", "special", "ultimate", "passive"]) {
    const p = prior[kind], s = source[kind];
    if (valid(s)) abilities[kind] = preferIncoming || !valid(p)
      ? s : Math.max(p, s);
    else if (valid(p)) abilities[kind] = p;
  }
  return Object.keys(abilities).length ? {abilities} : {};
}

async function readJsonArray(source) {
  const file = source.file;
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      throw new Error(`${file} is not an array`);
    }

    return parsed;
  } catch (e) {
    if (e?.code === "ENOENT") {
      console.warn(`[merge-rosters] Missing source file: ${file} -> ignored`);
      return [];
    }

    throw e;
  }
}

function mergePlayerEntry(target, source) {
  if (!target.player && source.player) target.player = source.player;
  if (!target.playerKey && source.playerKey) target.playerKey = source.playerKey;
  if (!target.alliance && source.alliance) target.alliance = source.alliance;

  const sourceChars = source?.chars && typeof source.chars === "object" ? source.chars : {};
  const sourceIso = source?.iso && typeof source.iso === "object" ? source.iso : {};

  for (const [charKeyRaw, srcChar] of Object.entries(sourceChars)) {
    const charKey = normalizeKey(charKeyRaw);

    if (!charKey || !srcChar || typeof srcChar !== "object") continue;

    const srcPower = toInt(srcChar.power);
    const srcLevel = toInt(srcChar.level);
    const srcGear = toInt(srcChar.gear);
    // R2 may omit ISO matrix progress for a newly observed character.
    // An absent value means unknown, not ISO level zero.
    const hasIsoMax = srcChar.isoMax !== undefined && srcChar.isoMax !== null &&
      srcChar.isoMax !== "" && Number.isSafeInteger(Number(srcChar.isoMax)) &&
      Number(srcChar.isoMax) >= 0;
    const srcIsoMax = hasIsoMax ? toInt(srcChar.isoMax) : null;
    const srcYellowStars = toInt(srcChar.yellowStars);
    const srcRedStars = toInt(srcChar.redStars);
    const srcDiamonds = toInt(srcChar.diamonds);

    const prev = target.chars[charKey];
    const prevPower = prev ? toInt(prev.power) : -1;

    if (!prev || srcPower > prevPower) {
      target.chars[charKey] = {
        power: srcPower,
        level: srcLevel,
        gear: srcGear,
        ...(hasIsoMax ? {isoMax: srcIsoMax} :
          prev?.isoMax !== undefined ? {isoMax: toInt(prev.isoMax)} : {}),
        yellowStars: srcYellowStars,
        redStars: srcRedStars,
        diamonds: srcDiamonds,
        ...mergeAbilityLevels(prev, srcChar, true),
      };

      if (sourceIso[charKey] && typeof sourceIso[charKey] === "object") {
        target.iso[charKey] = {
          isoClass: (sourceIso[charKey].isoClass ?? "").toString(),
          isoColor: (sourceIso[charKey].isoColor ?? "").toString(),
          ...(Number.isSafeInteger(sourceIso[charKey].isoClassLevel) &&
            sourceIso[charKey].isoClassLevel >= 0
            ? {isoClassLevel: sourceIso[charKey].isoClassLevel} : {}),
        };
      }

      continue;
    }

    if (srcPower === prevPower) {
      prev.level = Math.max(toInt(prev.level), srcLevel);
      prev.gear = Math.max(toInt(prev.gear), srcGear);
      if (hasIsoMax) prev.isoMax = Math.max(toInt(prev.isoMax), srcIsoMax);
      prev.yellowStars = Math.max(toInt(prev.yellowStars), srcYellowStars);
      prev.redStars = Math.max(toInt(prev.redStars), srcRedStars);
      prev.diamonds = Math.max(toInt(prev.diamonds), srcDiamonds);
      Object.assign(prev, mergeAbilityLevels(prev, srcChar, false));

      if (!target.iso[charKey] && sourceIso[charKey] && typeof sourceIso[charKey] === "object") {
        target.iso[charKey] = {
          isoClass: (sourceIso[charKey].isoClass ?? "").toString(),
          isoColor: (sourceIso[charKey].isoColor ?? "").toString(),
          ...(Number.isSafeInteger(sourceIso[charKey].isoClassLevel) &&
            sourceIso[charKey].isoClassLevel >= 0
            ? {isoClassLevel: sourceIso[charKey].isoClassLevel} : {}),
        };
      }
    }
  }
}

async function main() {
  const arrays = await Promise.all(SOURCES.map(readJsonArray));
  const allPlayers = arrays.flat();

  const byPlayer = new Map();

  for (const row of allPlayers) {
    const player = (row?.player ?? "").toString().trim();
    const playerKey = normalizeKey(row?.playerKey || row?.player || "");
    const alliance = (row?.alliance ?? "").toString().trim();
    const allianceKey = normalizeKey(alliance);
    if (!playerKey || !allianceKey) continue;
    // Same nicknames can exist in distinct independent alliances.
    // Never merge their character powers or ISO in one roster.
    const identity = allianceKey + ":" + playerKey;

    if (!byPlayer.has(identity)) {
      byPlayer.set(identity, {
        player,
        playerKey,
        alliance,
        chars: {},
        iso: {},
      });
    }

    mergePlayerEntry(byPlayer.get(identity), row);
  }

  const out = Array.from(byPlayer.values()).sort((a, b) =>
    (a.player || a.playerKey).localeCompare(b.player || b.playerKey, "fr", {
      sensitivity: "base",
    })
  );

  console.log(`[merge-rosters] Sources:`);
  SOURCES.forEach((source, index) => {
    console.log(`- ${source.file}`);
    console.log(`  ${source.key}: ${arrays[index].length} players`);
  });
  console.log(`[merge-rosters] Total players: ${out.length}`);

  if (DRY_RUN) {
    console.log(`[merge-rosters] DRY_RUN=1, would write ${OUT_FILE}`);
    return;
  }

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(out, null, 2), "utf8");

  console.log(`[merge-rosters] Wrote ${out.length} players -> ${OUT_FILE}`);
}

main().catch((e) => {
  console.error("❌ merge-rosters fatal:", e);
  process.exit(1);
});
