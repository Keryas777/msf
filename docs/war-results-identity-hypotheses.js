/* Experimental local proposals from measured evidence. */
(function (root) {
  "use strict";

  function propose(text, edits, budget = 12) {
    if (typeof text !== "string" || !Array.isArray(edits) || edits.length > 256 ||
        !Number.isInteger(budget) || budget < 1 || budget > 32) {
      throw new TypeError("Invalid identity proposal budget or inputs");
    }
    const chars = Array.from(text);
    if (chars.length > 96) return { candidates: [], considered: 0, truncated: false };
    const byText = new Map();
    edits.forEach((edit, order) => {
      if (!edit || typeof edit !== "object") return;
      const { start, end, replacement, priority } = edit;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 ||
          end < start || end > chars.length || typeof replacement !== "string" ||
          Array.from(replacement).length > 96 || !Number.isSafeInteger(priority)) return;
      const proposed = chars.slice(0, start).join("") + replacement + chars.slice(end).join("");
      if (/^\p{White_Space}*$/u.test(proposed) || proposed === text || Array.from(proposed).length > 96) return;
      const prior = byText.get(proposed);
      if (!prior || priority > prior.score) {
        byText.set(proposed, { text: proposed, score: priority, order, edit, unicodeIdentity: "unconfirmed" });
      }
    });
    const ordered = [...byText.values()].sort((a, b) => b.score - a.score || a.order - b.order);
    return { candidates: ordered.slice(0, budget).map(({ order, ...item }) => item),
      considered: ordered.length, truncated: ordered.length > budget };
  }

  const api = Object.freeze({ propose });
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WarResultsIdentityHypotheses = api;
})(typeof globalThis === "object" ? globalThis : this);
