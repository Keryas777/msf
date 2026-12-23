// One-time migration of the November source format to the December source format.
// The original fingerprints and all unexplained changes are retained in the audit.
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { takeSnapshot } from "./update-msf-release-history.mjs";

const read = async p => JSON.parse(await fs.readFile(p, "utf8"));
const stable = v => Array.isArray(v) ? v.map(stable) :
  v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])) : v;
const arena = v => JSON.stringify(stable(v)) === '{"owner":{"procs":["DimensionalArenaExhausted"]}}';

// Recognize only the observed serialization changes. All other differences stay reviewable.
export function sameNovemberValue(a,b) {
  if (typeof a === "boolean" && typeof b === "string")
    return b === (a ? "yes" : "no") || b === (a ? "true" : "false");
  if (Array.isArray(a) && Array.isArray(b)) {
    if (b.length > a.length) b = b.filter(x => !arena(x));
    return a.length === b.length && a.every((v,i)=>sameNovemberValue(v,b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object" &&
      !Array.isArray(a) && !Array.isArray(b)) {
    const keys = Object.keys(a).sort();
    return JSON.stringify(keys) === JSON.stringify(Object.keys(b).sort()) &&
      keys.every(k=>sameNovemberValue(a[k],b[k]));
  }
  return a === b;
}

export function migrate(state, catalog, oldRaw, newRaw) {
  if (state.schemaVersion !== 1 || state.fingerprintMigration)
    throw Error("Unexpected or already migrated monitor state");
  const old = takeSnapshot(catalog,oldRaw), current = takeSnapshot(catalog,newRaw);
  const oldData=oldRaw.Data||oldRaw, newData=newRaw.Data||newRaw;
  const audit={schemaVersion:1,sourceCommit:"3573bba17939955642ebd45a0c3e149d08b673ea",
    sourcePath:"data/msf-capabilities/raw/characters.json",
    sourceGitBlob:"8f93feef1478c0c59645fb5227b626be2fb97062",
    observedNewSourceCommit:"6a020f4e85af10fab77b16257f95fc56a5a2a740",
    newSourceGitBlob:"db064e9393bdde309f4b6b2e279c16e00298a3e6",
    migrationDate:"2026-12-23", changes:[]};
  const next=structuredClone(state), candidates=[];
  for (const [id,entry] of Object.entries(state.characters)) {
    if (!old[id] || !current[id]) continue;
    const fields=[];
    for (const [key,hash] of Object.entries(entry.fingerprints||{})) {
      if (hash !== old[id].fingerprints[key]) throw Error("Original fingerprint mismatch: "+id+"/"+key);
      const newHash=current[id].fingerprints[key];
      if (!newHash || hash===newHash) continue;
      const equivalent=sameNovemberValue(oldData[id]?.[key],newData[id]?.[key]);
      fields.push({field:key,previous:hash,current:newHash,
        classification:equivalent?"serialization":"requires_review"});
      next.characters[id].fingerprints[key]=newHash;
    }
    const review=fields.filter(f=>f.classification==="requires_review").map(f=>f.field);
    if (review.length) candidates.push({characterId:id,observedAt:"2026-12-20T00:12:31Z",
      changedFields:review,status:"migration_change_requires_review"});
    const traitsChanged=JSON.stringify(entry.traits)!==JSON.stringify(current[id].traits);
    if (fields.length || traitsChanged) audit.changes.push({characterId:id,fields,
      ...(traitsChanged ? {previousTraits:entry.traits,currentTraits:current[id].traits} : {})});
    next.characters[id].traits=current[id].traits;
  }
  next.fingerprintMigration={date:audit.migrationDate,auditPath:"data/msf-release-monitor/fingerprint-migration-2026-12.json"};
  next.unclassifiedChanges=[...(next.unclassifiedChanges||[]),...candidates].slice(-200);
  return {state:next,audit};
}

if (process.argv[1] && new URL(import.meta.url).pathname===process.argv[1]) {
  const oldPath=process.argv[2];
  if (!oldPath) throw Error("Supply the historical raw JSON path");
  const statePath="data/msf-release-monitor/state.json";
  const [state,catalog,oldRaw,newRaw]=await Promise.all([
    read(statePath),read("docs/data/msf-characters.json"),read(oldPath),
    read("data/msf-capabilities/raw/characters.json")]);
  const result=migrate(state,catalog,oldRaw,newRaw);
  if (process.argv.includes("--write")) {
    const raw=await fs.readFile(oldPath);
    const hash=createHash("sha1").update("blob "+raw.length).update(Buffer.from([0])).update(raw).digest("hex");
    if (hash!==result.audit.sourceGitBlob) throw Error("Historical source blob mismatch");
    const fresh=await fs.readFile("data/msf-capabilities/raw/characters.json");
    const freshHash=createHash("sha1").update("blob "+fresh.length).update(Buffer.from([0])).update(fresh).digest("hex");
    if (freshHash!==result.audit.newSourceGitBlob) throw Error("Current source blob mismatch");
    await fs.writeFile(statePath,JSON.stringify(result.state,null,2)+"\n");
    await fs.writeFile("data/msf-release-monitor/fingerprint-migration-2026-12.json",
      JSON.stringify(result.audit,null,2)+"\n");
  }
  console.log("Migrated records",result.audit.changes.length);
}
