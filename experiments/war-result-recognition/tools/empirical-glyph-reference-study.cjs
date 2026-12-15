"use strict";

// Compare native SDF references with empirical glyphs from disjoint source
// captures and alliance identities. Inputs and outputs contain private labels
// and image-derived data; they must remain outside the repository.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const [enginePathArg, supervisedPathArg, nativePathArg, masksPathArg,
  matchesPathArg, targetedPathArg, manifestPathArg, outputPathArg] = process.argv.slice(2);
if ([enginePathArg, supervisedPathArg, nativePathArg, masksPathArg,
  matchesPathArg, targetedPathArg, manifestPathArg, outputPathArg].some(value => !value)) {
  throw new Error("Usage: node empirical-glyph-reference-study.cjs ENGINE.js SUPERVISED.json NATIVE_PACKS.json TARGET_MASKS.json TARGET_MATCHES.json TARGETED_QUERIES.json MANIFEST.json OUTPUT.json");
}
const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
const sourceBytes = fs.readFileSync(enginePathArg);
const engineBlob = crypto.createHash("sha1")
  .update(`blob ${sourceBytes.length}\0`).update(sourceBytes).digest("hex");
require(path.resolve(enginePathArg));
const engine = globalThis.WarResultsIdentityEngine;
if (!engine || typeof engine.createGlyphLibrary !== "function") {
  throw new Error("Identity engine glyph library API is missing");
}

const supervised = readJson(supervisedPathArg);
const nativePacks = readJson(nativePathArg);
const maskAudit = readJson(masksPathArg);
const matchAudit = readJson(matchesPathArg);
const targetedQueries = readJson(targetedPathArg);
const manifest = readJson(manifestPathArg);
if (!Array.isArray(supervised) || maskAudit.kind !== "private-exact-engine-glyph-query-mask-audit-v1" ||
  matchAudit.kind !== "private-targeted-glyph-template-matching-profile-ablation" ||
  matchAudit.labelsUnicodeVerified !== false || !Array.isArray(nativePacks) ||
  !Array.isArray(targetedQueries.rows)) {
  throw new TypeError("Unexpected private study input schema");
}

const norm = value => String(value).normalize("NFC").replace(/\s+/gu, " ").trim().toLocaleLowerCase("und");
const rankInfo = new Map();
for (const capture of manifest.captures || []) {
  for (const row of capture.rows || []) {
    if (rankInfo.has(row.rank)) throw new Error(`Duplicate source rank ${row.rank}`);
    rankInfo.set(row.rank, { file: capture.file, sha256: capture.sha256,
      label: row.visualLabel, split: capture.split });
  }
}
const trainingRanks = new Set(supervised.map(row => row.rank));
const trainingCaptures = new Set();
const trainingIdentities = new Set();
const occurrenceKeys = new Set();
const empiricalRefs = [];
for (const [index, row] of supervised.entries()) {
  const source = rankInfo.get(row.rank);
  if (!source || !source.sha256 || source.split !== "development") {
    throw new Error(`Missing development source provenance for supervised rank ${row.rank}`);
  }
  trainingCaptures.add(source.file);
  trainingIdentities.add(norm(source.label));
  const occurrenceKey = `${source.sha256}:${row.rank}:${index}`;
  if (occurrenceKeys.has(occurrenceKey)) throw new Error("Duplicate supervised glyph occurrence");
  occurrenceKeys.add(occurrenceKey);
  if (Array.from(row.text).length !== 1 || row.mask.length !== row.width * row.height) {
    throw new Error(`Malformed supervised glyph at rank ${row.rank}`);
  }
  empiricalRefs.push({ text: row.text, font: "empirical-development",
    sourceHash: source.sha256, width: row.width, height: row.height, mask: row.mask });
}
if (empiricalRefs.length !== 82) throw new Error(`Expected 82 supervised references, got ${empiricalRefs.length}`);

const matchRows = new Map((matchAudit.rows || []).map(row => [row.rank, row]));
const masksByRank = new Map((maskAudit.rows || []).map(row => [row.rank, row]));
const targetedByRank = new Map(targetedQueries.rows.filter(row => row.protocol === "expanded-history")
  .map(row => [row.rank, row]));
function uniqueAlignedLabelCharacter(ocrSequence, visualLabel, index) {
  const left=Array.from(ocrSequence),right=Array.from(visualLabel),n=left.length,m=right.length;
  if(index<0||index>=n)return null;
  const forward=Array.from({length:n+1},()=>Array(m+1).fill(0));
  const backward=Array.from({length:n+1},()=>Array(m+1).fill(0));
  for(let i=0;i<=n;i++)forward[i][0]=i;
  for(let j=0;j<=m;j++)forward[0][j]=j;
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)forward[i][j]=Math.min(
    forward[i-1][j]+1,forward[i][j-1]+1,forward[i-1][j-1]+Number(left[i-1]!==right[j-1]));
  for(let i=n;i>=0;i--)backward[i][m]=n-i;
  for(let j=m;j>=0;j--)backward[n][j]=m-j;
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)backward[i][j]=Math.min(
    backward[i+1][j]+1,backward[i][j+1]+1,backward[i+1][j+1]+Number(left[i]!==right[j]));
  const distance=forward[n][m],possible=new Set();
  for(let j=0;j<=m;j++)if(forward[index][j]+1+backward[index+1][j]===distance)possible.add(null);
  for(let j=0;j<m;j++)if(forward[index][j]+Number(left[index]!==right[j])+backward[index+1][j+1]===distance)possible.add(right[j]);
  if(possible.size!==1||possible.has(null))return null;
  return [...possible][0];
}
const evaluation = [];
let skippedAmbiguous = 0;
let skippedWhitespace = 0;
let expectedMismatches = 0;
for (const [rank, source] of rankInfo) {
  if (trainingCaptures.has(source.file)) continue;
  if (trainingIdentities.has(norm(source.label))) {
    throw new Error(`Training and evaluation identities overlap at rank ${rank}`);
  }
  const maskRow = masksByRank.get(rank);
  const matchRow = matchRows.get(rank);
  const targetedRow = targetedByRank.get(rank);
  if (!maskRow || !matchRow || !targetedRow) continue;
  for (const target of maskRow.targets || []) {
    const targetQuery=(targetedRow.targetPositions||[]).find(item=>item.index===target.index);
    const expected = targetQuery && uniqueAlignedLabelCharacter(targetedRow.baseCharacterSequence,
      targetedRow.label,target.index);
    if (typeof expected !== "string" || Array.from(expected).length !== 1) {
      skippedAmbiguous++;
      continue;
    }
    if (/^\s$/u.test(expected)) {
      skippedWhitespace++;
      continue;
    }
    const archivedExpected=(matchRow.targets||[]).find(item=>item.index===target.index)?.expected;
    if(archivedExpected!==expected)expectedMismatches++;
    for (const [profile, maskData] of Object.entries(target.masks || {})) {
      const tight = maskData?.tight;
      if (!tight || !Array.isArray(tight.rows) || tight.rows.length !== tight.height) continue;
      const flat = tight.rows.join("").split("").map(bit => bit === "1" ? 1 : 0);
      if (flat.length !== tight.width * tight.height) throw new Error("Malformed target mask");
      evaluation.push({ rank, sourceFile: source.file, sourceHash: source.sha256,
        allianceIdentity: source.label, index: target.index, expected, profile,
        query: { width: tight.width, height: tight.height, mask: Uint8Array.from(flat) } });
    }
  }
}
if (!evaluation.length) throw new Error("No capture-disjoint evaluation queries were found");

const empiricalPack = { id: "empirical-disjoint-development", references: empiricalRefs };
const empiricalAlphabet = new Set(empiricalRefs.map(ref => ref.text));
const nativeSharedAlphabet = nativePacks.map(pack => ({ ...pack,
  references: pack.references.filter(ref => empiricalAlphabet.has(ref.text)) }))
  .filter(pack => pack.references.length > 0);
const families = [
  { id: "native-sdf128", packs: nativePacks },
  { id: "native-sdf128-shared-alphabet", packs: nativeSharedAlphabet },
  { id: "empirical-only", packs: [empiricalPack] },
  { id: "native-plus-empirical", packs: [...nativePacks, empiricalPack] },
  { id: "native-plus-empirical-shared-alphabet", packs: [...nativeSharedAlphabet, empiricalPack] }
];
const parameters = { strategy: "tolerant-shape", minScore: 0.90, minMargin: 0.04 };
const summaries = [];
const details = [];
for (const family of families) {
  const library = engine.createGlyphLibrary(family.packs);
  const knownCharacters = new Set(family.packs.flatMap(pack => pack.references.map(ref => ref.text)));
  const expectedLibraries = new Map();
  for (const expected of new Set(evaluation.map(item => item.expected))) {
    const references = family.packs.flatMap(pack => pack.references).filter(ref => ref.text === expected);
    if (references.length) expectedLibraries.set(expected,
      engine.createGlyphLibrary([{ id: `expected-${expected.codePointAt(0)}`, references }]));
  }
  const counts = new Map();
  for (const item of evaluation) {
    const key = `${family.id}\0${item.profile}`;
    if (!counts.has(key)) counts.set(key, { family: family.id, profile: item.profile,
      queries: 0, expectedPresent: 0, top1: 0, top5: 0, acceptedCorrect: 0,
      acceptedWrong: 0, abstentions: 0, expectedInTop5: 0, rankHistogram: {},
      meanTopMargin: 0, meanExpectedScore: null, meanTopMinusExpected: null,
      margins: [], expectedScores: [], topMinusExpected: [] });
    const stats = counts.get(key);
    const result = library.match(item.query, parameters);
    const candidates = result.candidates || [];
    const expectedResult = expectedLibraries.get(item.expected)?.match(item.query, parameters);
    const expectedScore = expectedResult?.candidates?.[0]?.score ?? null;
    const expectedIndex = candidates.findIndex(candidate => candidate.text === item.expected);
    const top = candidates[0] || null;
    const margin = candidates.length > 1 ? candidates[0].score - candidates[1].score : null;
    stats.queries++;
    stats.expectedPresent += Number(knownCharacters.has(item.expected));
    stats.top1 += Number(top?.text === item.expected);
    stats.top5 += Number(candidates.slice(0, 5).some(candidate => candidate.text === item.expected));
    stats.expectedInTop5 += Number(expectedIndex >= 0);
    const rankBucket = expectedIndex >= 0 ? String(expectedIndex + 1) : "greater-than-5-or-tied-out";
    stats.rankHistogram[rankBucket] = (stats.rankHistogram[rankBucket] || 0) + 1;
    if (result.text === null) stats.abstentions++;
    else if (result.text === item.expected) stats.acceptedCorrect++;
    else stats.acceptedWrong++;
    if (margin !== null) stats.margins.push(margin);
    if (expectedScore !== null) {
      stats.expectedScores.push(expectedScore);
      if (top) stats.topMinusExpected.push(top.score - expectedScore);
    }
    details.push({ family: family.id, profile: item.profile, rank: item.rank,
      sourceFile: item.sourceFile, sourceHash: item.sourceHash, allianceIdentity: item.allianceIdentity,
      index: item.index, expected: item.expected, expectedPresent: knownCharacters.has(item.expected),
      matchText: result.text, reason: result.reason, expectedRankBucket: rankBucket,
      expectedScore,
      margin, candidates, diagnostics: result.diagnostics });
  }
  for (const stat of counts.values()) {
    const sum = stat.margins.reduce((total, value) => total + value, 0);
    stat.meanTopMargin = stat.margins.length ? sum / stat.margins.length : null;
    stat.meanExpectedScore = stat.expectedScores.length ?
      stat.expectedScores.reduce((total, value) => total + value, 0) / stat.expectedScores.length : null;
    stat.meanTopMinusExpected = stat.topMinusExpected.length ?
      stat.topMinusExpected.reduce((total, value) => total + value, 0) / stat.topMinusExpected.length : null;
    delete stat.margins;
    delete stat.expectedScores;
    delete stat.topMinusExpected;
    stat.top1Rate = stat.top1 / stat.queries;
    stat.top5Rate = stat.top5 / stat.queries;
    stat.referenceCoverage = stat.expectedPresent / stat.queries;
    summaries.push(stat);
  }
  family.cache = library.matchCacheStats?.() ?? null;
}

const output = { kind: "private-identity-empirical-glyph-study-v1", labelsUnicodeVerified: false,
  engineBlob, parameters, training: { referenceOccurrences: empiricalRefs.length,
    sourceCaptureCount: trainingCaptures.size, sourceCaptures: [...trainingCaptures].sort(),
    sourceRanks: [...trainingRanks].sort((a, b) => a - b),
    uniqueProvisionalAllianceIdentities: trainingIdentities.size },
  evaluation: { targetMasks: evaluation.length, uniqueSourceCaptures: new Set(evaluation.map(x => x.sourceFile)).size,
    uniqueProvisionalAllianceIdentities: new Set(evaluation.map(x => norm(x.allianceIdentity))).size,
    skippedAmbiguousTargetPositions: skippedAmbiguous,
    skippedWhitespaceTargetPositions: skippedWhitespace,
    archivedExpectedMappingMismatches: expectedMismatches,
    sourceCaptures: [...new Set(evaluation.map(x => x.sourceFile))].sort() },
  families: families.map(family => ({ id: family.id,
    references: family.packs.reduce((sum, pack) => sum + pack.references.length, 0),
    candidateCharacters: new Set(family.packs.flatMap(pack => pack.references.map(ref => ref.text))).size,
    cache: family.cache })),
  summaries, details,
  limitations: ["Labels are provisional visual transcriptions, not certified Unicode identities.",
    "Evaluation excludes every screenshot capture and provisional alliance identity used to source empirical references.",
    "The 82 source references were rank-specifically supervised and are not an automatic segmentation result.",
    "The matcher exposes only its top five candidate list; ranks below five are right-censored.",
    "Similarity scores and margins are not calibrated probabilities."] };
fs.writeFileSync(outputPathArg, JSON.stringify(output));
console.log(JSON.stringify({ kind: output.kind, engineBlob, training: output.training,
  evaluation: output.evaluation, families: output.families, summaries,
  outputPath: path.resolve(outputPathArg) }));
