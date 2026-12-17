#!/usr/bin/env python3
"""Evaluate absent hypotheses from archived development runs. Output is private."""
import argparse
import collections
import difflib
import json
import unicodedata as ud
from pathlib import Path


def root(text):
    return "".join(c for c in ud.normalize("NFD", text.casefold()) if not ud.combining(c))


def edit_distance(a, b):
    row = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        next_row = [i]
        for j, cb in enumerate(b, 1):
            next_row.append(min(row[j] + 1, next_row[-1] + 1, row[j-1] + (ca != cb)))
        row = next_row
    return row[-1]


def classes(op, observed, expected, groups):
    tags = []
    a, b = observed, expected
    if a.replace(" ", "") == b.replace(" ", ""):
        tags.append("space")
    if a and b and ud.normalize("NFC", a) == ud.normalize("NFC", b):
        tags.append("canonical-equivalence")
    if a and b and root(a) == root(b) and a.casefold() != b.casefold():
        tags.append("accent-or-mark")
    if a and b and a != b and a.casefold() == b.casefold():
        tags.append("case")
    if any(ud.category(c).startswith(("P", "S")) for c in a+b):
        tags.append("symbol-or-punctuation")
    if any(ud.category(c) in ("No", "Lm") or "CIRCLED" in ud.name(c, "") for c in b):
        tags.append("decorative-or-raised")
    if any(any(word in ud.name(c, "") for word in ("STROKE", "BARRED", "OVERLAY")) for c in b):
        tags.append("stroke-or-overlay")
    if any(ud.category(c).startswith("M") for c in b):
        tags.append("combining-mark")
    if any(x != y and y in groups.get(x, ()) for x in a for y in b):
        tags.append("homoglyph-family")
    if op in ("insert", "delete"):
        tags.append("missing-in-ocr" if op == "insert" else "excess-in-ocr")
    elif len(a) != len(b):
        tags.append("possible-merge-or-fragment")
    return tags or ["substitution"]


def run(report, ocr, packs, v5, families):
    native = {ref["text"] for pack in packs for ref in pack["references"]}
    rows = collections.defaultdict(list)
    for row in ocr["rows"]:
        if row["protocol"] == "expanded-history" and row.get("text"):
            rows[row["rank"]].append(row["text"])
    visual = {row["rank"]: {c["text"] for c in row["v5"]["candidates"] if c.get("text")}
              for row in v5["rows"]}
    missing = []
    for row in report["details"]:
        expected = row["expected"]
        if row["covered"]:
            continue
        options = list(dict.fromkeys([row["baseline"], *rows[row["rank"]]]))
        closest = min(options, key=lambda text: edit_distance(text, expected))
        comparable = "[symbol]" not in expected
        edits = []
        for op, a, b, c, d in difflib.SequenceMatcher(None, closest, expected, autojunk=False).get_opcodes():
            if op != "equal":
                edits.append({"ocr": closest[a:b], "expected": expected[c:d], "operation": op,
                              "causes": classes(op, closest[a:b], expected[c:d], families)})
        absent_native = sorted(set(expected)-native-{" "}) if comparable else None
        missing.append({"rank": row["rank"], "expected": expected, "baseline": row["baseline"],
                        "closestOcr": closest, "closestOcrDistance": edit_distance(closest, expected),
                        "edits": edits, "nativeScalarsAbsent": absent_native, "literalReference": comparable,
                        "ocrContainsExpected": expected in options, "v5ContainsExpected": expected in visual.get(row["rank"], ()),
                        "limitReached": len(row["scores"]) >= report["parameters"]["limit"],
                        "assessment": "Hypotheses about image causes require visual confirmation."})
    summary = collections.Counter()
    for row in missing:
        summary.update(set(t for edit in row["edits"] for t in edit["causes"]))
    return {"kind": "private-identity-hypothesis-diagnosis-v1", "labelsUnicodeVerified": False,
            "count": len(missing), "categoriesByName": dict(summary),
            "capReached": sum(m["limitReached"] for m in missing),
            "literalReferences": sum(m["literalReference"] for m in missing), "rows": missing}


def cap_control(baseline,ocr,families,report):
    import importlib.util
    spec = importlib.util.spec_from_file_location("render",Path(__file__).with_name("identity-render-sequence-study.py"))
    render = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(render)
    variants = collections.defaultdict(list)
    for row in ocr["rows"]:
        if row["protocol"] == "expanded-history":
            variants[row["rank"]].append({"text":row["text"]})
    output = {}
    for limit in (48,72,96):
        candidates = {row["rank"]:render.hypotheses(row["reads"]+variants[row["rank"]],families,limit)
                      for row in baseline}
        output[str(limit)] = {"coverage":sum(row["expected"] in candidates[row["rank"]] for row in report["details"]),
                             "candidates":sum(map(len,candidates.values()))}
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("report", "ocr", "native", "v5", "families", "output"):
        parser.add_argument("--"+key, required=True)
    parser.add_argument("--reads",help="Optional baseline OCR JSON for the candidate cap control")
    args = parser.parse_args()
    read = lambda key: json.loads(Path(getattr(args, key)).read_text(encoding="utf-8"))
    families = collections.defaultdict(list)
    for group in read("families"):
        for char in group:
            families[char].extend(group)
    result = run(read("report"), read("ocr"), read("native"), read("v5"), families)
    if args.reads:
        result["legacyCapControl"] = cap_control(read("reads"),read("ocr"),families,read("report"))
    Path(args.output).write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
