#!/usr/bin/env python3
"""Offline source-color fidelity and space diagnostics. Outputs are private.

Color error measures pixel reconstruction, not correctness of glyph colors.
Space matching uses provisional visual transcriptions and exact neighbor alignment.
"""
import argparse
import difflib
import importlib.util
import json
from pathlib import Path
import numpy as np

spec = importlib.util.spec_from_file_location("render", Path(__file__).with_name("identity-render-sequence-study.py"))
render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(render)


def spaces(text):
    count, positions = 0, []
    for char in text:
        if char.isspace():
            positions.append(count)
        else:
            count += 1
    return "".join(c for c in text if not c.isspace()), positions


def space_counts(predicted, expected):
    a, pa = spaces(predicted)
    b, pb = spaces(expected)
    mapping = {}
    for block in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for offset in range(block.size):
            mapping[block.a + offset] = block.b + offset
    mapped = []
    for position in pa:
        if position == 0 and mapping.get(0) == 0:
            mapped.append(0)
        elif position == len(a) and mapping.get(position-1) == len(b)-1:
            mapped.append(len(b))
        elif position > 0 and position in mapping and mapping.get(position-1) == mapping[position]-1:
            mapped.append(mapping[position])
    from collections import Counter
    true = sum((Counter(mapped) & Counter(pb)).values())
    return true, len(pa)-true, len(pb)-true


def palette_error(pixels, count):
    if not len(pixels):
        return None
    data = pixels.astype(np.float32)
    # Deterministic initialization along brightness, using only source pixels.
    ordered = data[np.argsort(data.mean(axis=1))]
    centers = ordered[np.linspace(0, len(ordered)-1, count).astype(int)].copy()
    for _ in range(10):
        labels = ((data[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2).argmin(axis=1)
        for i in range(count):
            if np.any(labels == i):
                centers[i] = data[labels == i].mean(axis=0)
    labels = ((data[:, None, :] - centers[None, :, :]) ** 2).sum(axis=2).argmin(axis=1)
    return float(np.abs(data - centers[labels]).mean())


def run(crops, reads, result):
    by_rank = {r["rank"]: r["reads"] for r in reads}
    colors = []
    for crop in crops:
        rgba = np.asarray(crop["rgba"], dtype=np.uint8).reshape(crop["height"], crop["width"], 4)
        mask = render.foreground(rgba, by_rank[crop["rank"]])
        pixels = rgba[..., :3][mask]
        colors.append({"rank": crop["rank"], "foregroundPixels": len(pixels),
                       "oneColorMae": palette_error(pixels, 1), "threeColorMae": palette_error(pixels, 3)})
    spaces_summary = {}
    methods = ["baseline", "reviewSuggestion"] + list(result["details"][0]["rankings"])
    for method in methods:
        tp = fp = fn = exact = 0
        for row in result["details"]:
            prediction = row[method] if method in ("baseline", "reviewSuggestion") else row["rankings"][method][0]
            a, b, c = space_counts(prediction, row["expected"])
            tp += a
            fp += b
            fn += c
            exact += b == 0 and c == 0
        spaces_summary[method] = dict(correct=tp, extra=fp, missing=fn, exactSpacePositions=exact)
    return {"kind": "private-identity-color-space-v1", "labelsUnicodeVerified": False,
            "colorMetric": "mean absolute RGB channel error on source foreground, 0 to 255",
            "colorCoverage": sum(c["foregroundPixels"] > 0 for c in colors),
            "meanOneColorMae": float(np.mean([c["oneColorMae"] for c in colors if c["oneColorMae"] is not None])),
            "meanThreeColorMae": float(np.mean([c["threeColorMae"] for c in colors if c["threeColorMae"] is not None])),
            "spaces": spaces_summary, "colorDetails": colors}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("crops", "reads", "render", "output"):
        parser.add_argument("--"+key, required=True)
    args = parser.parse_args()
    read = lambda path: json.loads(Path(path).read_text(encoding="utf-8"))
    report = run(read(args.crops), read(args.reads), read(args.render))
    Path(args.output).write_text(json.dumps(report, indent=2), encoding="utf-8")
