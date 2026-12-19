"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");

async function main() {
  const [input] = process.argv.slice(2);
  if (!input) throw Error("Usage: node identity-proposal-parity.cjs PRIVATE_PARITY.json");
  await import("../../../docs/war-results-identity-hypotheses.js");
  const rows = JSON.parse(fs.readFileSync(input, "utf8"));
  for (const [index, row] of rows.entries()) {
    const actual = globalThis.WarResultsIdentityHypotheses.propose(row.text, row.edits, row.budget);
    try { assert.deepEqual(actual, row.expected); }
    catch (error) { throw Error(`Proposal parity failed for private case ${index + 1}`, { cause: error }); }
  }
  process.stdout.write(JSON.stringify({ cases: rows.length, parity: "exact" }) + "\n");
}

main().catch(error => {
  // Avoid printing the private assertion diff.
  process.stderr.write(error.message + "\n");
  process.exitCode = 1;
});
