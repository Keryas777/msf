"use strict";

// Reversible candidate grouping helpers. Unicode strings remain distinct;
// similarity families only widen a search set and never rewrite identity.
const HOMOGLYPH_GROUPS = [
  ["A", "Α", "А", "ɑ", "α", "а"], ["B", "Β", "В", "в", "β"],
  ["C", "С", "с", "Ϲ", "ϲ"], ["E", "Ε", "Е", "е", "ε"],
  ["H", "Η", "Н", "н", "һ"], ["I", "Ι", "І", "Ӏ", "і", "l", "ı", "ǀ", "1"],
  ["J", "Ј", "ј"], ["K", "Κ", "К", "к", "κ"], ["M", "Μ", "М", "м", "μ"],
  ["N", "Ν", "п", "Π", "η"], ["O", "Ο", "О", "ο", "о", "0"],
  ["P", "Ρ", "Р", "р", "ρ"], ["S", "Ѕ", "ѕ"], ["T", "Τ", "Т", "т", "τ"],
  ["X", "Χ", "Х", "х", "χ"], ["Y", "Υ", "У", "у", "γ"], ["Z", "Ζ", "З", "з"],
  ["a", "а", "ɑ", "α"], ["c", "с", "ϲ"], ["e", "е", "ε"], ["i", "і", "ı", "ι"],
  ["o", "о", "ο", "0"], ["p", "р", "ρ"], ["s", "ѕ"], ["x", "х", "χ"], ["y", "у", "γ"]
];

const homoglyphByCharacter = new Map();
for (const group of HOMOGLYPH_GROUPS) {
  for (const character of group) {
    const family = homoglyphByCharacter.get(character) || new Set();
    for (const candidate of group) family.add(candidate);
    homoglyphByCharacter.set(character, family);
  }
}

function alignedObservedCharacters(baseSequence, candidateSequence, index) {
  const left = Array.from(String(baseSequence).replace(/\s+/gu, ""));
  const right = Array.from(String(candidateSequence).replace(/\s+/gu, ""));
  const n = left.length, m = right.length;
  if (!Number.isInteger(index) || index < 0 || index >= n) {
    return { characters: [], alignmentAmbiguous: true };
  }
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
  const characters = new Set();
  let deletionPossible = false;
  for (let j = 0; j <= m; j++) {
    if (forward[index][j] + 1 + backward[index + 1][j] === distance) deletionPossible = true;
  }
  for (let j = 0; j < m; j++) {
    if (forward[index][j] + Number(left[index] !== right[j]) + backward[index + 1][j + 1] === distance) {
      characters.add(right[j]);
    }
  }
  return { characters: [...characters], alignmentAmbiguous: deletionPossible || characters.size !== 1 };
}

function expandObservedCharacters(seeds) {
  const out = new Set(seeds);
  for (const seed of seeds) {
    if (typeof seed !== "string" || Array.from(seed).length !== 1) continue;
    out.add(seed.toLowerCase());
    out.add(seed.toUpperCase());
    for (const candidate of homoglyphByCharacter.get(seed) || []) out.add(candidate);
  }
  return out;
}

function decompositionRoot(value) {
  return String(value).normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("und");
}

function charactersForObservedEvidence(evidenceCharacters, referencesByText) {
  const seeds = new Set(evidenceCharacters);
  const roots = new Set([...seeds].map(decompositionRoot).filter(Boolean));
  const out = new Set();
  for (const text of referencesByText.keys()) {
    if (Array.from(text).some(character => seeds.has(character) || roots.has(decompositionRoot(character)))) {
      out.add(text);
    }
  }
  return out;
}

function charactersNearestByAspect(query, referencesByText, limit = 128) {
  const queryAspect = Number(query?.width) / Number(query?.height);
  if (!Number.isFinite(queryAspect) || queryAspect <= 0 || !Number.isInteger(limit) || limit < 1) return new Set();
  const ranked = [];
  for (const [text, references] of referencesByText) {
    const distances = references.map(reference => Number.isFinite(reference.width) &&
      Number.isFinite(reference.height) && reference.width > 0 && reference.height > 0 ?
      Math.abs(Math.log((reference.width / reference.height) / queryAspect)) : null)
      .filter(Number.isFinite).sort((a, b) => a - b);
    if (distances.length) ranked.push({ text, distance: distances[Math.floor((distances.length - 1) / 2)] });
  }
  ranked.sort((a, b) => a.distance - b.distance || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
  return new Set(ranked.slice(0, limit).map(item => item.text));
}

function intersectSets(a, b) { return new Set([...a].filter(value => b.has(value))); }
function unionSets(a, b) { return new Set([...a, ...b]); }

module.exports = { HOMOGLYPH_GROUPS, alignedObservedCharacters,
  expandObservedCharacters, charactersForObservedEvidence,
  charactersNearestByAspect, intersectSets, unionSets };
