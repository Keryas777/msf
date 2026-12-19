#!/usr/bin/env python3
"""Offline exploratory ranking of correlated OCR hypotheses.

Reports include observed/expected text; write them only to a private path.

Word boxes are compared to an unlabelled local-bright foreground proxy. This
feature measures spatial omission only; it is not evidence that the OCR text
inside a box is correct, and scores are ranking utilities, not probabilities.
"""
import argparse
import json
import math
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter


def distance(a, b):
    a, b = list(a), list(b)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(cur[-1] + 1, prev[j] + 1,
                           prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def family(variant):
    if variant == "baseline_rgb_2x_bicubic":
        return "rgb-original"
    if variant == "green_2x_bicubic":
        return "green-channel"
    if variant.startswith("otsu_"):
        return "global-threshold"
    if variant.startswith("local_bright_mask") or variant.startswith("local_dark_mask"):
        return "local-binary-mask"
    if variant.startswith("local_"):
        return "local-soft-contrast"
    return "grayscale-enhancement"


def box_coverage(row, image, protocol):
    x0, y0, x1, y1 = row["rect"]
    if protocol == "expanded-history":
        rect = (x0, max(0, y0 - 8), min(image.width, x1 + 80), min(image.height, y1 + 8))
    else:
        rect = (x0, y0, x1, y1)
    crop = image.crop(rect).convert("L")
    arr = np.asarray(crop, dtype=np.float32)
    bg = gaussian_filter(arr, sigma=(3.0, 14.0), mode="nearest")
    ink = (arr - bg) > 8.0
    total = int(ink.sum())
    if total == 0:
        return 0.0, 0
    scale = 3 if row["variant"] == "gray_3x_bicubic" else 2
    covered = np.zeros(ink.shape, dtype=bool)
    for box in row["boxes"]:
        left = max(0, int(math.floor(box["left"] / scale)))
        top = max(0, int(math.floor(box["top"] / scale)))
        right = min(ink.shape[1], int(math.ceil((box["left"] + box["width"]) / scale)))
        bottom = min(ink.shape[0], int(math.ceil((box["top"] + box["height"]) / scale)))
        if right > left and bottom > top:
            covered[top:bottom, left:right] = True
    return float((ink & covered).sum() / total), total


def score_read(read, coverage, support):
    conf = read["confidence"] if read["confidence"] is not None else -1.0
    return {
        "confidence": conf,
        "confidenceCoverage": 0.75 * conf + 25.0 * coverage,
        "coverageHeavy": 0.50 * conf + 50.0 * coverage,
        "confidenceCoverageSupport": 0.75 * conf + 25.0 * coverage + 2.5 * support,
        "majoritySupport": float(support),
    }


def run(args):
    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    inputs = json.loads(Path(args.input).read_text(encoding="utf-8"))
    source_by_rank = {}
    label_split = {}
    for capture in manifest["captures"]:
        image = Image.open(Path(args.screenshots) / capture["file"]).convert("RGB")
        for row in capture["rows"]:
            source_by_rank[row["rank"]] = (image, row)
            label_split[row["rank"]] = (row["visualLabel"], capture["split"])

    reads = inputs["rows"]
    by_rank_protocol = defaultdict(list)
    for row in reads:
        image, manifest_row = source_by_rank[row["rank"]]
        coverage, fg_pixels = box_coverage({**row, "rect": manifest_row["rect"]}, image, row["protocol"])
        row["inkCoverage"] = coverage
        row["foregroundPixels"] = fg_pixels
        row["family"] = family(row["variant"])
        by_rank_protocol[(row["rank"], row["protocol"])].append(row)

    summaries = {}
    row_outputs = []
    for (rank, protocol), group in sorted(by_rank_protocol.items()):
        label, split = label_split[rank]
        # A vote is counted at most once per preprocessing family and PSM, so
        # the dozen near-duplicate threshold settings do not act as many votes.
        support = defaultdict(set)
        for r in group:
            if r["text"]:
                support[r["text"]].add((r["family"], r["psm"]))
        candidates = {}
        for r in group:
            text = r["text"]
            if not text:
                continue
            features = score_read(r, r["inkCoverage"], len(support[text]))
            item = candidates.setdefault(text, {"text": text, "sources": [], "support": len(support[text]),
                                                "scores": {k: -float("inf") for k in features}})
            item["sources"].append({"variant": r["variant"], "psm": r["psm"],
                                    "confidence": r["confidence"], "inkCoverage": r["inkCoverage"],
                                    "durationMs": r["durationMs"]})
            for name, value in features.items():
                item["scores"][name] = max(item["scores"][name], value)
        ranked = {}
        for policy in ["confidence", "confidenceCoverage", "coverageHeavy",
                       "confidenceCoverageSupport", "majoritySupport"]:
            ranked[policy] = sorted(candidates.values(),
                                    key=lambda c: (-c["scores"][policy], -c["support"], c["text"]))
        row_result = {"rank": rank, "protocol": protocol, "split": split,
                      "label": label, "candidateCount": len(candidates),
                      "foregroundPixels": max((r["foregroundPixels"] for r in group), default=0),
                      "rows": {}}
        for policy, ordered in ranked.items():
            row_result["rows"][policy] = {
                "top1": ordered[0]["text"] if ordered else "",
                "top5": [x["text"] for x in ordered[:5]],
                "top1Margin": (ordered[0]["scores"][policy] - ordered[1]["scores"][policy]) if len(ordered) > 1 else None,
                "top1Support": ordered[0]["support"] if ordered else 0,
                "candidateCount": len(ordered),
                "oracleTop5Errors": min((distance(label, x["text"]) for x in ordered[:5]), default=len(label)),
                "oracleAllErrors": min((distance(label, x["text"]) for x in ordered), default=len(label)),
                "top5Exact": any(x["text"] == label for x in ordered[:5]),
                "allExact": any(x["text"] == label for x in ordered),
            }
        row_outputs.append(row_result)

    methods = ["confidence", "confidenceCoverage", "coverageHeavy",
               "confidenceCoverageSupport", "majoritySupport"]
    for protocol in sorted({p for _, p in by_rank_protocol}):
        summaries[protocol] = {}
        for split in ["development", "reserved-for-later-validation", "all"]:
            selected = [r for r in row_outputs if r["protocol"] == protocol and
                        (split == "all" or r["split"] == split)]
            summaries[protocol][split] = {"names": len(selected), "methods": {}}
            for method in methods:
                errors = exact = top5_exact = oracle5_errors = oracleall_errors = unique = 0
                for row in selected:
                    result = row["rows"][method]
                    errors += distance(row["label"], result["top1"])
                    exact += result["top1"] == row["label"]
                    top5_exact += result["top5Exact"]
                    oracle5_errors += result["oracleTop5Errors"]
                    oracleall_errors += result["oracleAllErrors"]
                    unique += result["candidateCount"]
                summaries[protocol][split]["methods"][method] = {
                    "top1Errors": errors, "top1Exact": exact,
                    "top5ContainsExact": top5_exact,
                    "oracleTop5Errors": oracle5_errors,
                    "oracleAllCandidatesErrors": oracleall_errors,
                    "candidateCountMean": unique / len(selected) if selected else None,
                }

    report = {"kind": "private-ocr-multihypothesis-ranking-study",
              "labelsUnicodeVerified": False,
              "input": str(args.input), "candidateRows": len(reads),
              "policies": summaries, "rows": row_outputs,
              "limitations": ["Tesseract confidence is an engine score, not a calibrated probability.",
                             "Word-box foreground coverage measures spatial omissions, not character correctness.",
                             "OCR and image transforms share correlated evidence; support counts are not independent votes.",
                             "All labels are provisional visual transcripts; the reserved 12 names were already inspected.",
                             "Top-5 includes unique OCR strings after retaining all source provenance in the candidate record."]}
    Path(args.output).write_text(json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"policies": summaries, "output": str(args.output)}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--screenshots", required=True, type=Path)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    run(parser.parse_args())


if __name__ == "__main__":
    main()
