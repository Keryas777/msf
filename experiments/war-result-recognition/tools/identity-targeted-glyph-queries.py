#!/usr/bin/env python3
"""Build target positions from OCR disagreement across predeclared prep families.

Generated reports include provisional name text; keep them private."""
import argparse
import json
from collections import defaultdict
from pathlib import Path


REPRESENTATIVES = {
    "baseline_rgb_2x_bicubic": "rgb",
    "gray_unsharp": "gray-unsharp",
    "local_bright_mask": "local-mask",
    "otsu_bright_on_black": "global-threshold",
    "local_bright_soft_x4": "local-soft",
}


def changes(anchor, candidate):
    a, b = list(anchor), list(candidate)
    n, m = len(a), len(b)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1): dp[i][0] = i
    for j in range(m + 1): dp[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            dp[i][j] = min(dp[i - 1][j] + 1, dp[i][j - 1] + 1,
                           dp[i - 1][j - 1] + (a[i - 1] != b[j - 1]))
    i, j, changed = n, m, set()
    while i or j:
        if i and j and dp[i][j] == dp[i - 1][j - 1] + (a[i - 1] != b[j - 1]):
            if a[i - 1] != b[j - 1]: changed.add(i - 1)
            i -= 1; j -= 1
        elif i and dp[i][j] == dp[i - 1][j] + 1:
            changed.add(i - 1); i -= 1
        else:
            if n: changed.add(min(i, n - 1))
            j -= 1
    return changed


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--manifest", required=True, type=Path)
    ap.add_argument("--char-boxes", required=True, type=Path)
    ap.add_argument("--variant-reads", required=True, type=Path)
    ap.add_argument("--baseline-reads-manifest", required=True, type=Path)
    ap.add_argument("--baseline-reads-expanded", required=True, type=Path)
    ap.add_argument("--output", required=True, type=Path)
    args = ap.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    labels = {row["rank"]: row["visualLabel"] for capture in manifest["captures"] for row in capture["rows"]}
    splits = {row["rank"]: capture["split"] for capture in manifest["captures"] for row in capture["rows"]}
    char_rows = json.loads(args.char_boxes.read_text(encoding="utf-8"))["rows"]
    variant_rows = json.loads(args.variant_reads.read_text(encoding="utf-8"))["rows"]
    baseline_reads = {}
    for protocol, path in (("manifest", args.baseline_reads_manifest),
                           ("expanded-history", args.baseline_reads_expanded)):
        baseline_reads[protocol] = {row["rank"]: row for row in json.loads(path.read_text(encoding="utf-8"))}
    out = []
    for protocol in ("manifest", "expanded-history"):
        for boxes_row in [r for r in char_rows if r["protocol"] == protocol]:
            rank = boxes_row["rank"]
            reads = {r["psm"]: r for r in baseline_reads[protocol][rank]["reads"]}
            boxes_by_psm = {r["psm"]: r["boxes"] for r in boxes_row["reads"]}
            base_psm = 11 if boxes_by_psm[11] else 7
            base_boxes = boxes_by_psm[base_psm]
            anchor = "".join(b["text"] for b in base_boxes)
            family_positions = defaultdict(set)
            family_sources = defaultdict(lambda: defaultdict(list))
            for variant, family in REPRESENTATIVES.items():
                for source in [r for r in variant_rows if r["rank"] == rank and
                               r["protocol"] == protocol and r["variant"] == variant and r["psm"] in (11, 7)]:
                    text = "".join(source["text"].split())
                    changed = changes(anchor, text)
                    family_positions[family].update(changed)
                    for index in changed:
                        observed = list(text)
                        family_sources[family][index].append({"variant": variant, "psm": source["psm"],
                                                              "candidateText": text})
            support = defaultdict(set)
            for family, indices in family_positions.items():
                for index in indices: support[index].add(family)
            targets = []
            for index, families in sorted(support.items()):
                if len(families) < 2 or index >= len(base_boxes):
                    continue
                box = base_boxes[index]
                targets.append({"index": index, "observed": box["text"], "bbox": box["bbox"],
                                "families": sorted(families),
                                "supportingSources": {f: family_sources[f].get(index, []) for f in sorted(families)}})
            out.append({"rank": rank, "split": splits[rank], "protocol": protocol,
                        "label": labels[rank], "basePsm": base_psm,
                        "baseText": reads[base_psm]["text"], "baseConfidence": reads[base_psm]["confidence"],
                        "baseCharacterSequence": anchor, "baseCharacterBoxes": base_boxes,
                        "targetPositions": targets, "targetCount": len(targets),
                        "variantFamilies": list(REPRESENTATIVES.values()),
                        "fullVisualFallbackRequired": not bool(base_boxes)})
    report = {"kind": "private-targeted-glyph-queries-v1", "families": REPRESENTATIVES,
              "targetRule": "at least two distinct preparation families disagree with the raw RGB PSM 11 character alignment; no label is consulted",
              "correlationNote": "Families share Tesseract and the same screenshot, so disagreement is a trigger only, not independent votes.",
              "rows": out}
    args.output.write_text(json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"rows": len(out), "targetPositions": sum(r["targetCount"] for r in out),
                      "fallbackRows": sum(r["fullVisualFallbackRequired"] for r in out),
                      "byProtocol": {p: sum(r["targetCount"] for r in out if r["protocol"] == p)
                                    for p in ("manifest", "expanded-history")}}))


if __name__ == "__main__":
    main()
