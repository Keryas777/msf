"use strict";

// Offline comparison of OCR-derived candidate groups against the full native
// glyph library. Candidate groups are built before any visual label is read.
// All inputs and detailed outputs can contain private alliance names or
// image-derived data; keep them outside the repository.

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { performance } = require("node:perf_hooks");
const { alignedObservedCharacters, expandObservedCharacters,
  charactersForObservedEvidence, charactersNearestByAspect,
  intersectSets, unionSets } = require("./identity-reference-candidate-groups.cjs");

const [enginePath, supervisedPath, nativePath, maskAuditPath, ocrPath,
  manifestPath, referenceStudyPath, outputPath] = process.argv.slice(2);
if ([enginePath, supervisedPath, nativePath, maskAuditPath, ocrPath,
  manifestPath, referenceStudyPath, outputPath].some(value => !value)) {
  throw new Error("Usage: node identity-reference-preselection-study.cjs ENGINE.js SUPERVISED.json NATIVE_PACKS.json MASK_AUDIT.json OCR_TARGETS.json MANIFEST.json REFERENCE_STUDY.json OUTPUT.json");
}

const readJson = file => JSON.parse(fs.readFileSync(file, "utf8"));
const engineBytes = fs.readFileSync(enginePath);
const engineBlob = crypto.createHash("sha1")
  .update(`blob ${engineBytes.length}\0`).update(engineBytes).digest("hex");
require(path.resolve(enginePath));
const engine = globalThis.WarResultsIdentityEngine;
if (!engine || typeof engine.createGlyphLibrary !== "function") {
  throw new Error("Identity engine glyph library API is missing");
}

const supervised = readJson(supervisedPath);
const nativePacks = readJson(nativePath);
const maskAudit = readJson(maskAuditPath);
const ocrTargets = readJson(ocrPath);
const manifest = readJson(manifestPath);
const referenceStudy = readJson(referenceStudyPath);
if (!Array.isArray(supervised) || !Array.isArray(nativePacks) ||
  maskAudit.kind !== "private-exact-engine-glyph-query-mask-audit-v1" ||
  !Array.isArray(ocrTargets.rows) || !Array.isArray(manifest.captures) ||
  referenceStudy.kind !== "private-identity-empirical-glyph-study-v1" ||
  referenceStudy.labelsUnicodeVerified !== false) {
  throw new TypeError("Unexpected private study input schema");
}
if (referenceStudy.engineBlob !== engineBlob) {
  throw new Error(`Reference study uses ${referenceStudy.engineBlob}, current engine is ${engineBlob}`);
}

const normalizeIdentity = value => String(value).normalize("NFC")
  .replace(/\s+/gu, " ").trim().toLocaleLowerCase("und");
const sourceByRank = new Map();
for (const capture of manifest.captures) {
  for (const row of capture.rows || []) {
    if (sourceByRank.has(row.rank)) throw new Error(`Duplicate manifest rank ${row.rank}`);
    sourceByRank.set(row.rank, { file: capture.file, sha256: capture.sha256,
      label: row.visualLabel, split: capture.split });
  }
}
const trainingCaptures = new Set();
const trainingIdentities = new Set();
for (const row of supervised) {
  const source = sourceByRank.get(row.rank);
  if (!source || source.split !== "development" || !source.sha256) {
    throw new Error(`Missing development provenance for supervised rank ${row.rank}`);
  }
  trainingCaptures.add(source.file);
  trainingIdentities.add(normalizeIdentity(source.label));
}

function uniqueAlignedLabelCharacter(ocrSequence, visualLabel, index) {
  const left = Array.from(ocrSequence);
  const right = Array.from(visualLabel);
  const n = left.length, m = right.length;
  if (index < 0 || index >= n) return null;
  const forward = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  const backward = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) forward[i][0] = i;
  for (let j = 0; j <= m; j++) forward[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    forward[i][j] = Math.min(forward[i - 1][j] + 1,
      forward[i][j - 1] + 1,
      forward[i - 1][j - 1] + Number(left[i - 1] !== right[j - 1]));
  }
  for (let i = n; i >= 0; i--) backward[i][m] = n - i;
  for (let j = m; j >= 0; j--) backward[n][j] = m - j;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    backward[i][j] = Math.min(backward[i + 1][j] + 1,
      backward[i][j + 1] + 1,
      backward[i + 1][j + 1] + Number(left[i] !== right[j]));
  }
  const distance = forward[n][m];
  const possible = new Set();
  for (let j = 0; j <= m; j++) {
    if (forward[index][j] + 1 + backward[index + 1][j] === distance) possible.add(null);
  }
  for (let j = 0; j < m; j++) {
    if (forward[index][j] + Number(left[index] !== right[j]) + backward[index + 1][j + 1] === distance) {
      possible.add(right[j]);
    }
  }
  if (possible.size !== 1 || possible.has(null)) return null;
  return [...possible][0];
}

const referenceRows = nativePacks.flatMap(pack => pack.references.map(reference => ({ pack: pack.id, reference })));
const referencesByText = new Map();
for (const item of referenceRows) {
  const text = item.reference.text;
  if (!referencesByText.has(text)) referencesByText.set(text, []);
  referencesByText.get(text).push(item.reference);
}
const nativeCharacters = new Set(referencesByText.keys());
const MORPHOLOGY_CANDIDATE_BUDGET = 128;

const ocrByRank = new Map(ocrTargets.rows.filter(row => row.protocol === "expanded-history")
  .map(row => [row.rank, row]));
const maskByRank = new Map(maskAudit.rows.map(row => [row.rank, row]));
const pending = [];
let skippedCapture = 0, skippedIdentity = 0, skippedAmbiguous = 0, skippedWhitespace = 0;
for (const [rank, source] of sourceByRank) {
  if (trainingCaptures.has(source.file)) { skippedCapture++; continue; }
  if (trainingIdentities.has(normalizeIdentity(source.label))) { skippedIdentity++; continue; }
  const masks = maskByRank.get(rank);
  const reads = ocrByRank.get(rank);
  if (!masks || !reads) continue;
  for (const target of masks.targets || []) {
    const position = (reads.targetPositions || []).find(item => item.index === target.index);
    if (!position) continue;
    const ocrTexts = [];
    for (const sources of Object.values(position.supportingSources || {})) {
      for (const source of sources || []) if (typeof source.candidateText === "string") {
        ocrTexts.push({ family: source.variant || "unspecified", psm: source.psm ?? null,
          text: source.candidateText });
      }
    }
    const baseSequence = String(reads.baseCharacterSequence || "");
    const seeds = new Set();
    const familyCandidates = new Map();
    const alignedReads = [];
    if (typeof position.observed === "string" && Array.from(position.observed).length === 1) seeds.add(position.observed);
    for (const source of ocrTexts) {
      const aligned = alignedObservedCharacters(baseSequence, source.text, target.index);
      const familySet = familyCandidates.get(source.family) || new Set();
      for (const character of aligned.characters) {
        if (Array.from(character).length === 1 && !/^\s$/u.test(character)) seeds.add(character);
        if (Array.from(character).length === 1 && !/^\s$/u.test(character)) familySet.add(character);
      }
      familyCandidates.set(source.family, familySet);
      alignedReads.push({ family: source.family, psm: source.psm, text: source.text,
        alignedCharacters: aligned.characters, alignmentAmbiguous: aligned.alignmentAmbiguous });
    }
    const evidence = new Set(seeds);
    const expanded = expandObservedCharacters(evidence);
    const consensusSeeds = new Set(typeof position.observed === "string" ? [position.observed] : []);
    const supportByCharacter = new Map();
    for (const [family, characters] of familyCandidates) for (const character of characters) {
      const families = supportByCharacter.get(character) || new Set();
      families.add(family);
      supportByCharacter.set(character, families);
    }
    for (const [character, families] of supportByCharacter) if (families.size >= 2) consensusSeeds.add(character);
    const consensusExpanded = expandObservedCharacters(consensusSeeds);
    const masksByProfile = target.masks || {};
    for (const [profile, maskData] of Object.entries(masksByProfile)) {
      const tight = maskData?.tight;
      if (!tight || !Array.isArray(tight.rows) || tight.rows.length !== tight.height) continue;
      const bits = tight.rows.join("");
      if (bits.length !== tight.width * tight.height || /[^01]/u.test(bits)) {
        throw new Error(`Malformed query mask at rank ${rank}, position ${target.index}, profile ${profile}`);
      }
      pending.push({ rank, sourceFile: source.file, sourceHash: source.sha256,
        index: target.index, profile, query: { width: tight.width, height: tight.height,
          mask: Uint8Array.from(bits, bit => bit === "1" ? 1 : 0) },
        ocrEvidence: { observed: position.observed || null, alignedSeeds: [...seeds],
          consensusSeeds: [...consensusSeeds], supportByCharacter: Object.fromEntries([...supportByCharacter]
            .map(([character, families]) => [character, [...families]])), alignedReads,
          alignedSourceCount: ocrTexts.length, distinctPreparationFamilies: [...new Set(ocrTexts.map(item => item.family))],
          alternatives: ocrTexts, alignmentAmbiguousCount: ocrTexts.filter(item =>
            alignedObservedCharacters(baseSequence, item.text, target.index).alignmentAmbiguous).length },
        candidateSets: { ocr: charactersForObservedEvidence(evidence, referencesByText),
          homoglyph: charactersForObservedEvidence(expanded, referencesByText),
          ocrConsensus: charactersForObservedEvidence(consensusSeeds, referencesByText),
          homoglyphConsensus: charactersForObservedEvidence(consensusExpanded, referencesByText),
          morphology: charactersNearestByAspect({ width: tight.width, height: tight.height },
            referencesByText, MORPHOLOGY_CANDIDATE_BUDGET) } });
    }
  }
}
if (!pending.length) throw new Error("No eligible evaluation masks were found");

// Candidate groups above are now frozen. Only from this point onward does the
// tool read a visual label, solely for evaluation (never for selection).
const labelByRank = new Map([...sourceByRank].map(([rank, source]) => [rank, source.label]));
const expectedByPosition = new Map();
for (const [rank, reads] of ocrByRank) {
  const label = labelByRank.get(rank);
  if (typeof label !== "string") continue;
  for (const position of reads.targetPositions || []) {
    expectedByPosition.set(`${rank}:${position.index}`,
      uniqueAlignedLabelCharacter(reads.baseCharacterSequence, label, position.index));
  }
}
for (const item of pending) {
  const expected = expectedByPosition.get(`${item.rank}:${item.index}`);
  if (typeof expected !== "string" || Array.from(expected).length !== 1) { skippedAmbiguous++; item.expected = null; }
  else if (/^\s$/u.test(expected)) { skippedWhitespace++; item.expected = null; }
  else item.expected = expected;
}
const evaluation = pending.filter(item => item.expected !== null);
const targetKeys = new Set(evaluation.map(item => `${item.rank}:${item.index}`));
const perPosition = new Map();
for (const item of evaluation) {
  if (!perPosition.has(`${item.rank}:${item.index}`)) perPosition.set(`${item.rank}:${item.index}`, item);
}
if (perPosition.size !== 70) throw new Error(`Expected the same 70 positions, got ${perPosition.size}`);

const heapUsedBeforeLibrary = process.memoryUsage().heapUsed;
const fullLibraryStart = performance.now();
const fullLibrary = engine.createGlyphLibrary(nativePacks);
const fullLibrarySetupMs = performance.now() - fullLibraryStart;
const memoryAfterFullLibrary = process.memoryUsage();
const params = { strategy: "tolerant-shape", minScore: 0.90, minMargin: 0.04 };
const selections = ["ocr", "ocrConsensus", "homoglyph", "homoglyphConsensus", "morphology",
  "ocrHomoglyphIntersection", "homoglyphMorphologyUnion"];
const methodRows = [];
const times = Object.fromEntries([...selections, "full", "progressive"].map(key => [key, { setupMs: 0, matchMs: 0,
  referencesScanned: 0, queryCount: 0, candidateChars: 0, maxReferences: 0,
  descriptorPixelCells: 0, maxDescriptorPixelCells: 0 }]));
const progressiveStages = { ocr: 0, homoglyph: 0, homoglyphMorphologyUnion: 0, full: 0 };
let fullTopCache = 0;

function makePacks(characters) {
  return nativePacks.map(pack => ({ ...pack,
    references: pack.references.filter(reference => characters.has(reference.text)) }))
    .filter(pack => pack.references.length > 0);
}
function measureReferenceCells(packs) {
  return packs.reduce((sum, pack) => sum + pack.references.reduce((n, reference) =>
    n + (Number(reference.width) > 0 && Number(reference.height) > 0 ? reference.width * reference.height : 0), 0), 0);
}
function noReferenceResult() { return { text: null, reason: "no-reference", candidates: [], diagnostics: { candidateCount: 0 } }; }
function countReferences(packs) { return packs.reduce((n, pack) => n + pack.references.length, 0); }
function runGroup(name, characters, query) {
  const before = performance.now();
  const packs = makePacks(characters);
  const library = packs.length ? engine.createGlyphLibrary(packs) : null;
  const setupMs = performance.now() - before;
  const matchStart = performance.now();
  const result = library ? library.match(query, params) : noReferenceResult();
  const matchMs = performance.now() - matchStart;
  const refs = library?.referenceCount ?? 0;
  const cells = measureReferenceCells(packs);
  const stats = times[name];
  stats.setupMs += setupMs;
  stats.matchMs += matchMs;
  stats.referencesScanned += refs;
  stats.queryCount++;
  stats.candidateChars += characters.size;
  stats.maxReferences = Math.max(stats.maxReferences, refs);
  stats.descriptorPixelCells += cells;
  stats.maxDescriptorPixelCells = Math.max(stats.maxDescriptorPixelCells, cells);
  return { result, referenceCount: refs, referenceCharacters: new Set(packs.flatMap(pack => pack.references.map(reference => reference.text))),
    setupMs, matchMs, candidateCharCount: characters.size, descriptorPixelCells: cells };
}

for (const [positionKey, representative] of perPosition) {
  const expected = representative.expected;
  const queryByProfile = evaluation.filter(item => `${item.rank}:${item.index}` === positionKey);
  for (const queryItem of queryByProfile) {
  const aspect = charactersNearestByAspect(queryItem.query, referencesByText, MORPHOLOGY_CANDIDATE_BUDGET);
    const groups = {
      ocr: queryItem.candidateSets.ocr,
      ocrConsensus: queryItem.candidateSets.ocrConsensus,
      homoglyph: queryItem.candidateSets.homoglyph,
      homoglyphConsensus: queryItem.candidateSets.homoglyphConsensus,
      morphology: aspect,
      ocrHomoglyphIntersection: intersectSets(queryItem.candidateSets.homoglyph, aspect),
      homoglyphMorphologyUnion: unionSets(queryItem.candidateSets.homoglyph, aspect)
    };
    const fullStart = performance.now();
    const fullResult = fullLibrary.match(queryItem.query, params);
    const fullMatchMs = performance.now() - fullStart;
    const fullStats = times.full;
    fullStats.matchMs += fullMatchMs;
    fullStats.referencesScanned += fullLibrary.referenceCount;
    fullStats.queryCount++;
    fullStats.candidateChars += nativeCharacters.size;
    fullStats.maxReferences = Math.max(fullStats.maxReferences, fullLibrary.referenceCount);
    fullStats.descriptorPixelCells += measureReferenceCells(nativePacks);
    fullStats.maxDescriptorPixelCells = Math.max(fullStats.maxDescriptorPixelCells, measureReferenceCells(nativePacks));
    const outputs = { full: { result: fullResult, referenceCount: fullLibrary.referenceCount,
      referenceCharacters: nativeCharacters, setupMs: fullLibrarySetupMs, matchMs: fullMatchMs,
      candidateCharCount: nativeCharacters.size, descriptorPixelCells: measureReferenceCells(nativePacks) } };
    for (const name of selections) outputs[name] = runGroup(name, groups[name], queryItem.query);

    const selectedStages = ["ocr", "homoglyph", "homoglyphMorphologyUnion", "full"];
    let progressive = null;
    const searchedStages = [];
    for (const stage of selectedStages) {
      searchedStages.push(stage);
      const trial = outputs[stage];
      if (trial.result.text !== null) {
        progressive = { ...trial, stage };
        break;
      }
    }
    if (!progressive) progressive = { ...outputs.full, stage: "full" };
    progressiveStages[progressive.stage]++;
    progressive.expectedCovered = searchedStages.some(stage => outputs[stage].referenceCharacters.has(expected));
    progressive.searchedStages = searchedStages;
    progressive.top5ContainsExpected = (progressive.result.candidates || []).slice(0, 5)
      .some(candidate => candidate.text === expected);
    for (const stage of searchedStages) {
      const trial = outputs[stage];
      const progressiveStats = times.progressive;
      progressiveStats.setupMs += trial.setupMs;
      progressiveStats.matchMs += trial.matchMs;
      progressiveStats.referencesScanned += trial.referenceCount;
      progressiveStats.queryCount++;
      progressiveStats.candidateChars += trial.candidateCharCount;
      progressiveStats.maxReferences = Math.max(progressiveStats.maxReferences, trial.referenceCount);
      progressiveStats.descriptorPixelCells += trial.descriptorPixelCells;
      progressiveStats.maxDescriptorPixelCells = Math.max(progressiveStats.maxDescriptorPixelCells,
        trial.descriptorPixelCells);
    }
    methodRows.push({ rank: queryItem.rank, sourceFile: queryItem.sourceFile,
      sourceHash: queryItem.sourceHash, index: queryItem.index, profile: queryItem.profile,
      expected, ocrEvidence: queryItem.ocrEvidence,
      candidateCounts: Object.fromEntries(selections.map(name => [name, {
        chars: outputs[name].candidateCharCount, references: outputs[name].referenceCount,
        expectedPresent: outputs[name].referenceCharacters.has(expected) }])),
      results: Object.fromEntries(["full", ...selections].map(name => [name, {
        text: outputs[name].result.text, reason: outputs[name].result.reason,
        top1: outputs[name].result.candidates?.[0]?.text || null,
        top5: (outputs[name].result.candidates || []).slice(0, 5).map(candidate => candidate.text),
        expectedPresent: outputs[name].referenceCharacters.has(expected),
        top1Correct: outputs[name].result.candidates?.[0]?.text === expected,
        top5ContainsExpected: (outputs[name].result.candidates || []).slice(0, 5).some(candidate => candidate.text === expected),
        acceptedCorrect: outputs[name].result.text === expected,
        acceptedWrong: outputs[name].result.text !== null && outputs[name].result.text !== expected,
        abstained: outputs[name].result.text === null,
        margin: outputs[name].result.margin ?? null,
        setupMs: outputs[name].setupMs, matchMs: outputs[name].matchMs }])),
      progressive: { stage: progressive.stage, text: progressive.result.text,
        top1: progressive.result.candidates?.[0]?.text || null,
        top1Correct: progressive.result.candidates?.[0]?.text === expected,
        top5ContainsExpected: progressive.top5ContainsExpected,
        expectedCovered: progressive.expectedCovered,
        searchedStages: progressive.searchedStages,
        acceptedCorrect: progressive.result.text === expected,
        acceptedWrong: progressive.result.text !== null && progressive.result.text !== expected,
        abstained: progressive.result.text === null } });
  }
  if (global.gc) global.gc();
}

function summarize(rows, method) {
  const byProfile = {};
  for (const profile of [...new Set(rows.map(row => row.profile))]) {
    const subset = rows.filter(row => row.profile === profile);
    const methodResult = row => method === "progressive" ? row.progressive : row.results[method];
    const results = subset.map(methodResult);
    const eligibility = subset.map(row => method === "progressive" ? row.progressive.expectedCovered :
      method === "full" ? row.results.full.expectedPresent : row.candidateCounts[method].expectedPresent);
    const eligible = results.filter((_, index) => eligibility[index]);
    const baseOnEligible = subset.filter((_, index) => eligibility[index]).map(row => row.results.full);
    byProfile[profile] = { queries: subset.length,
      expectedCoverage: eligibility.filter(Boolean).length,
      top1: results.filter(result => result.top1Correct).length,
      top5: results.filter(result => result.top5ContainsExpected).length,
      top1ConditionalOnCoverage: eligible.filter(result => result.top1Correct).length,
      top5ConditionalOnCoverage: eligible.filter(result => result.top5ContainsExpected).length,
      pairedFullTop1OnSameCoveredPositions: baseOnEligible.filter(result => result.top1Correct).length,
      pairedFullTop5OnSameCoveredPositions: baseOnEligible.filter(result => result.top5ContainsExpected).length,
      acceptedCorrect: results.filter(result => result.acceptedCorrect).length,
      acceptedWrong: results.filter(result => result.acceptedWrong).length,
      abstentions: results.filter(result => result.abstained).length,
      wrongSuggestions: results.filter(result => result.top1 && !result.top1Correct).length };
  }
  return byProfile;
}

const summary = Object.fromEntries(["full", ...selections, "progressive"].map(method => [method, summarize(methodRows, method)]));
const progressiveDiff = { gainedCorrectAccepted: 0, introducedWrongAccepted: 0,
  replacedFullCorrect: 0, changedFullWrongToCorrect: 0, fellBackToFull: progressiveStages.full };
for (const row of methodRows) {
  const full = row.results.full, progressive = row.progressive;
  if (progressive.acceptedCorrect && full.text !== row.expected) progressiveDiff.gainedCorrectAccepted++;
  if (progressive.acceptedWrong && !full.acceptedWrong) progressiveDiff.introducedWrongAccepted++;
  if (full.acceptedCorrect && !progressive.acceptedCorrect) progressiveDiff.replacedFullCorrect++;
  if (full.acceptedWrong && progressive.acceptedCorrect) progressiveDiff.changedFullWrongToCorrect++;
}

const referenceByPosition = new Map(referenceStudy.details.filter(item => item.family === "native-sdf128")
  .map(item => [`${item.rank}:${item.index}:${item.profile}`, item]));
let archivedBaselineExactMatches = 0;
for (const row of methodRows) {
  const archived = referenceByPosition.get(`${row.rank}:${row.index}:${row.profile}`);
  if (!archived || archived.expected !== row.expected || archived.matchText !== row.results.full.text ||
      JSON.stringify((archived.candidates || []).slice(0, 5).map(candidate => candidate.text)) !==
        JSON.stringify(row.results.full.top5)) {
    throw new Error(`Full-library replay diverged from the archived result at ${row.rank}:${row.index}:${row.profile}`);
  }
  archivedBaselineExactMatches++;
}

const memEnd = process.memoryUsage();
const output = { kind: "private-identity-reference-preselection-study-v1",
  labelsUnicodeVerified: false, engineBlob,
  parameters: { strategy: params.strategy, minScore: params.minScore, minMargin: params.minMargin,
    morphologyCandidateBudget: MORPHOLOGY_CANDIDATE_BUDGET,
    morphologyAspectRule: "nearest reference characters by median absolute log aspect-ratio distance; used only for candidate grouping" },
  input: { nativeReferences: referenceRows.length, nativeCharacters: nativeCharacters.size,
    profiles: [...new Set(evaluation.map(item => item.profile))],
    uniquePositions: perPosition.size, evaluatedMasks: evaluation.length,
    sourceCaptures: [...new Set(evaluation.map(item => item.sourceFile))].sort(),
    provisionalLabels: true, expectedReadPhase: "after candidate groups are frozen",
    archivedFullBaselineExactMatches: archivedBaselineExactMatches,
    skippedCapture, skippedIdentity, skippedAmbiguous, skippedWhitespace,
    samePositionComparison: true, referenceStudyBlob: referenceStudy.engineBlob },
  timingAndMemory: { node: process.version, platform: process.platform, arch: process.arch,
    fullLibrarySetupMs, fullLibraryReferenceCount: fullLibrary.referenceCount,
      heapUsedBeforeLibraryBytes: heapUsedBeforeLibrary,
    rssAfterFullLibraryBytes: memoryAfterFullLibrary.rss,
    heapUsedAtEndBytes: memEnd.heapUsed, rssAtEndBytes: memEnd.rss,
    peakRssNativeUnits: process.resourceUsage().maxRSS,
    strategies: times },
  progressiveStages, progressiveDiff, summary, details: methodRows,
  limitations: ["Visual name labels remain provisional, not certified Unicode.",
    "OCR preparation families share Tesseract and the same screenshot; they are correlated evidence.",
    "A narrower candidate group can raise ranks or margins by removing the correct character.",
    "Candidate-group results are experimental and do not activate automatic acceptance.",
    "The two target positions without a native reference remain unknown; full search is mandatory when coverage cannot be established at runtime.",
    "Process RSS includes loaded private JSON and the full library; candidate-group memory is also reported as reference count and descriptor pixel-cell proxies."] };
fs.writeFileSync(outputPath, JSON.stringify(output));
console.log(JSON.stringify({ kind: output.kind, engineBlob,
  input: output.input, progressiveStages, progressiveDiff, summary,
  timingAndMemory: output.timingAndMemory, outputPath: path.resolve(outputPath) }));

