// Build a small shared index of modes explicitly named in Codex abilities.
// A mode mention is evidence of a mechanic, not proof of team specialization.
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

export function extractModes(character) {
  const modes = new Set();
  for (const ability of character.abilities || []) {
    for (const row of [...(ability.operations || []), ...(ability.mentions || [])]) {
      for (const mode of row.modes || []) {
        if (typeof mode === "string" && mode) modes.add(mode);
      }
    }
  }
  return [...modes].sort();
}

export async function buildModeEvidence(root) {
  const read = async path => JSON.parse(await readFile(path, "utf8"));
  const explorer = join(root, "docs/data/msf-capabilities-explorer");
  const manifest = await read(join(explorer, "manifest.json"));
  if (!/^generations\/sha256-[a-f0-9]{64}\/$/.test(manifest.currentPath)) throw Error("Invalid Codex generation");
  const generation = join(explorer, manifest.currentPath);
  const catalog = await read(join(generation, "characters.json"));
  const rows = [];
  for (const character of catalog.records) {
    if (!/^[A-Za-z0-9_-]+$/.test(character.id)) throw Error("Invalid character ID");
    const shard = await read(join(generation, "characters", character.id + ".json"));
    const modes = extractModes(shard);
    if (modes.length) rows.push([character.id, modes]);
  }
  rows.sort(([a], [b]) => a.localeCompare(b, "en"));
  return { schemaVersion: 1, source: {
    codexGeneration: "sha256-" + manifest.currentPayloadSetChecksum.replace(/^sha256:/, ""),
    scope: "explicit ability operation and mention modes"
  }, characters: Object.fromEntries(rows) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(process.cwd());
  const output = join(root, "docs/data/msf-codex-mode-evidence.json");
  const content = JSON.stringify(await buildModeEvidence(root), null, 2) + "\n";
  if (process.argv.includes("--check")) {
    if (await readFile(output, "utf8") !== content) throw Error("Codex mode evidence needs regeneration");
  } else {
    await writeFile(output, content);
  }
}
