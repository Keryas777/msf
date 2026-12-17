"use strict";

// Offline only. Inputs and per-position outputs may contain private data.
// OCR evidence and masks are frozen before labels are used for scoring.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { performance } = require("node:perf_hooks");
const { expandObservedCharacters, charactersForObservedEvidence } = require("./identity-reference-candidate-groups.cjs");

function rankWithTies(items, score) {
  const sorted = items.map(text => ({ text, score: score(text) })).sort((a, b) => b.score - a.score);
  const ranks = new Map();
  for (let i = 0; i < sorted.length;) {
    let end = i + 1;
    while (end < sorted.length && sorted[end].score === sorted[i].score) end++;
    for (let j = i; j < end; j++) ranks.set(sorted[j].text, (i + 1 + end) / 2);
    i = end;
  }
  return ranks;
}
function ordered(items, score) {
  return items.slice().sort((a, b) => score(b) - score(a) || (a < b ? -1 : a > b ? 1 : 0));
}
function rankGroup(chars, ocrScore, visualScore) {
  const o = rankWithTies(chars, ocrScore), v = rankWithTies(chars, visualScore);
  return { ocr: ordered(chars, ocrScore), visual: ordered(chars, visualScore),
    combined: ordered(chars, c => 1 / (60 + o.get(c)) + 1 / (60 + v.get(c))) };
}
function summarize(rows) {
  const sizes = rows.map(r => r.size).sort((a, b) => a - b);
  const n = rows.length;
  const methods = {};
  for (const method of ["ocr", "visual", "combined"]) {
    methods[method] = { top1: rows.filter(r => r[method][0] === r.expected).length,
      top5: rows.filter(r => r[method].slice(0, 5).includes(r.expected)).length };
  }
  return { positions: n, covered: rows.filter(r => r.present).length,
    absent: rows.filter(r => !r.present).length,
    meanSize: n ? sizes.reduce((a, b) => a + b, 0) / n : 0,
    medianSize: n ? (sizes[Math.floor((n - 1) / 2)] + sizes[Math.floor(n / 2)]) / 2 : 0,
    uniformExpectedTop1: rows.reduce((s, r) => s + (r.present && r.size ? 1 / r.size : 0), 0),
    uniformExpectedTop5: rows.reduce((s, r) => s + (r.present && r.size ? Math.min(5, r.size) / r.size : 0), 0),
    methods };
}

function main(args) {
  const [enginePath, nativePath, auditPath, studyPath, outputPath] = args;
  if (!outputPath) throw Error("Usage: node identity-equal-group-ranking.cjs ENGINE.js NATIVE.json MASKS.json STUDY.json PRIVATE_OUTPUT.json");
  const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
  require(path.resolve(enginePath));
  const engine = globalThis.WarResultsIdentityEngine;
  const packs = read(nativePath), audit = read(auditPath), study = read(studyPath);
  const byText = new Map();
  for (const pack of packs) for (const ref of pack.references) {
    if (!byText.has(ref.text)) byText.set(ref.text, []);
    byText.get(ref.text).push(ref);
  }
  const libraries = new Map();
  function library(text) {
    if (!libraries.has(text)) libraries.set(text, engine.createGlyphLibrary([{ id: "single-character",
      references: byText.get(text) || [] }]));
    return libraries.get(text);
  }
  const masks = new Map();
  for (const row of audit.rows) for (const target of row.targets || [])
    for (const [profile, data] of Object.entries(target.masks || {}))
      masks.set(`${row.rank}:${target.index}:${profile}`, data.tight);
  const start = performance.now(), pending = [];
  for (const row of study.details) {
    const tight = masks.get(`${row.rank}:${row.index}:${row.profile}`);
    if (!tight || !Array.isArray(tight.rows)) throw Error("Missing query mask");
    const query = { width: tight.width, height: tight.height,
      mask: Uint8Array.from(tight.rows.join(""), b => b === "1" ? 1 : 0) };
    const evidence = row.ocrEvidence;
    const groups = {
      ocr: charactersForObservedEvidence(evidence.alignedSeeds, byText),
      consensus: charactersForObservedEvidence(evidence.consensusSeeds, byText),
      homoglyph: charactersForObservedEvidence(expandObservedCharacters(evidence.alignedSeeds), byText),
      consensusHomoglyph: charactersForObservedEvidence(expandObservedCharacters(evidence.consensusSeeds), byText)
    };
    const visual = new Map();
    for (const text of new Set(Object.values(groups).flatMap(g => [...g]))) {
      const match = library(text).match(query, { strategy: "tolerant-shape" });
      visual.set(text, match.candidates[0]?.score ?? 0);
    }
    const ocrScore = text => {
      const chars = Array.from(text);
      let support = 0;
      for (const c of chars) support = Math.max(support, (evidence.supportByCharacter[c] || []).length);
      return support * 2 + Number(text === evidence.observed);
    };
    for (const [group, set] of Object.entries(groups)) {
      const chars = [...set];
      const rankings = rankGroup(chars, ocrScore, text => visual.get(text) || 0);
      pending.push({ key: `${row.rank}:${row.index}:${row.profile}`, profile: row.profile, group,
        size: chars.length, chars, ...rankings, expected: row.expected });
    }
  }
  const summary = {};
  for (const row of pending) {
    row.present = row.chars.includes(row.expected);
    const key = row.profile + "/" + row.group;
    (summary[key] ||= []).push(row);
  }
  const report = { kind: "private-equal-group-ranking-v1", labelsUnicodeVerified: false,
    parameters: { visual: "tolerant-shape", combined: "equal reciprocal rank, k=60",
      ocr: "preparation-family support then observed character", ties: "Unicode lexical order for displayed ranks",
      control: "uniform expected rank within identical group" },
    summary: Object.fromEntries(Object.entries(summary).map(([key, rows]) => [key, summarize(rows)])),
    elapsedMs: performance.now() - start, memory: process.memoryUsage(), details: pending };
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
}
module.exports = { rankWithTies, rankGroup, summarize };
if (require.main === module) main(process.argv.slice(2));
