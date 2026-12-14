#!/usr/bin/env python3
"""Summarize private identity crop/OCR variants without exporting names or reads."""
import argparse
import hashlib
import json
from pathlib import Path

OCR_SCALE_DESCRIPTION = "2x Pillow bicubic resize"


def distance(left, right):
    a, b = list(left), list(right)
    prior = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        current = [i]
        for j, cb in enumerate(b, 1):
            current.append(min(current[-1] + 1, prior[j] + 1,
                               prior[j - 1] + (ca != cb)))
        prior = current
    return prior[-1]


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def historical_baselines(development_v2, reserved_v4):
    rows = {r["rank"]: r for r in development_v2["rows"]}
    source = reserved_v4.get("source", reserved_v4)
    rows.update({r["rank"]: r for r in source["rows"]})
    if len(rows) != 40:
        raise ValueError(f"Expected 40 distinct historical rows, found {len(rows)}")
    return rows


def score_reads(rows, labels, splits):
    out = {}
    for split in ("development", "reserved-for-later-validation", "all"):
        selected = [r for r in rows if split == "all" or r["split"] == split]
        reference_scalars = sum(len(labels[r["rank"]]) for r in selected)
        methods = {}
        for psm in (11, 7):
            errors = exact = 0
            for row in selected:
                text = next((read["text"] for read in row["reads"]
                             if read["psm"] == psm), "")
                label = labels[row["rank"]]
                errors += distance(label, text)
                exact += text == label
            methods[f"psm{psm}"] = {
                "errors": errors,
                "referenceScalars": reference_scalars,
                "cer": errors / reference_scalars if reference_scalars else None,
                "exact": exact,
            }
        out[split] = {"names": len(selected), "referenceScalars": reference_scalars,
                      "methods": methods}
    return out


def crop_geometry(manifest, crops_by_protocol):
    rows = {r["rank"]: r for c in manifest["captures"] for r in c["rows"]}
    out = {}
    for protocol, crops in crops_by_protocol.items():
        by_rank = {r["rank"]: r for r in crops}
        if set(by_rank) != set(rows):
            raise ValueError(f"{protocol}: crop ranks differ from the manifest")
        incomplete = 0
        area_fractions = []
        missing_top_rows = missing_bottom_rows = 0
        missing_historical_pixels = 0
        for rank, row in rows.items():
            hx0, hy0, hx1, hy1 = row["rect"]
            crop = by_rank[rank]
            if crop.get("cropProtocol") != protocol:
                raise ValueError(f"Crop protocol mismatch at rank {rank}")
            x0, y0, x1, y1 = crop["cropRect"]
            ix0, iy0 = max(hx0, x0), max(hy0, y0)
            ix1, iy1 = min(hx1, x1), min(hy1, y1)
            area = max(0, ix1 - ix0) * max(0, iy1 - iy0)
            total = (hx1 - hx0) * (hy1 - hy0)
            area_fractions.append(area / total)
            incomplete += area != total
            missing_top_rows += int(y0 > hy0)
            missing_bottom_rows += int(y1 < hy1)
            missing_historical_pixels += total - area
        out[protocol] = {
            "cropSizes": [list(size) for size in sorted({(c["width"], c["height"]) for c in crops})],
            "rowsMissingAnyHistoricalArea": incomplete,
            "historicalAreaCoverageMin": min(area_fractions),
            "historicalAreaCoverageMean": sum(area_fractions) / len(area_fractions),
            "rowsMissingHistoricalTop": missing_top_rows,
            "rowsMissingHistoricalBottom": missing_bottom_rows,
            "missingHistoricalAreaPixels": missing_historical_pixels,
            "expandedRowsContainingHistoricalArea": len(rows) - incomplete,
        }
    return out


def run(args):
    manifest_path = Path(args.manifest)
    manifest = read_json(manifest_path)
    labels = {r["rank"]: r["visualLabel"]
              for c in manifest["captures"] for r in c["rows"]}
    splits = {r["rank"]: c["split"]
              for c in manifest["captures"] for r in c["rows"]}
    if len(labels) != 40:
        raise ValueError("Expected the 40-row private ranking manifest")
    for capture in manifest["captures"]:
        source = Path(args.screenshots) / capture["file"]
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        if digest != capture["sha256"]:
            raise ValueError(f"Source hash mismatch: {capture['file']}")

    input_paths = {
        "manifest": (args.manifest_crops, args.manifest_reads),
        "v5-fixed": (args.v5fixed_crops, args.v5fixed_reads),
        "history-horizontal": (args.horizontal_crops, args.horizontal_reads),
        "history-vertical": (args.vertical_crops, args.vertical_reads),
        "expanded-history": (args.expanded_crops, args.expanded_reads),
    }
    crop_inputs = {name: read_json(paths[0]) for name, paths in input_paths.items()}
    read_inputs = {name: read_json(paths[1]) for name, paths in input_paths.items()}
    geometry = crop_geometry(manifest, crop_inputs)
    if any(len(rows) != 40 for rows in read_inputs.values()):
        raise ValueError("Each protocol must have 40 OCR rows")
    tesseract_versions = {row.get("tesseractVersion")
                          for rows in read_inputs.values() for row in rows}
    if len(tesseract_versions) != 1 or None in tesseract_versions:
        raise ValueError("All OCR inputs must record one shared Tesseract version")

    baseline = historical_baselines(read_json(args.development_v2),
                                    read_json(args.reserved_v4))
    historic_reads = {r["rank"]: {x["psm"]: x["text"] for x in r["reads"]}
                      for r in read_inputs["manifest"]}
    baseline_matches = {
        f"psm{psm}": sum(historic_reads[rank].get(psm) ==
                          next((x["text"] for x in r["reads"] if x["psm"] == psm), "")
                          for rank, r in baseline.items())
        for psm in (11, 7)
    }
    report = {
        "kind": "private-identity-crop-protocol-comparison",
        "labelsUnicodeVerified": False,
        "manifestSha256": hashlib.sha256(manifest_path.read_bytes()).hexdigest(),
        "historicalOcrRowsMatchingArchivedInputs": baseline_matches,
        "ocrConfiguration": {"tesseract": next(iter(tesseract_versions)), "language": "eng", "psm": [11, 7],
                             "inputScale": OCR_SCALE_DESCRIPTION, "tsv": True},
        "geometry": geometry,
        "ocr": {name: score_reads(rows, labels, splits)
                for name, rows in read_inputs.items()},
        "interpretation": [
            "CER is measured against provisional visual labels, not certified Unicode.",
            "This report compares crop protocols and OCR only; it does not rank or accept identity candidates.",
            "history-horizontal preserves manifest x/y/height and adds 80 pixels right.",
            "history-vertical preserves manifest x/y/width and adds 8 pixels above and below.",
            "expanded-history preserves the full manifest rectangle and adds 80 pixels right plus 8 pixels above and below.",
        ],
    }
    Path(args.output).open("x", encoding="utf-8").write(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--screenshots", required=True, type=Path)
    parser.add_argument("--development-v2", required=True, type=Path)
    parser.add_argument("--reserved-v4", required=True, type=Path)
    parser.add_argument("--manifest-crops", required=True, type=Path)
    parser.add_argument("--manifest-reads", required=True, type=Path)
    parser.add_argument("--v5fixed-crops", required=True, type=Path)
    parser.add_argument("--v5fixed-reads", required=True, type=Path)
    parser.add_argument("--horizontal-crops", required=True, type=Path)
    parser.add_argument("--horizontal-reads", required=True, type=Path)
    parser.add_argument("--vertical-crops", required=True, type=Path)
    parser.add_argument("--vertical-reads", required=True, type=Path)
    parser.add_argument("--expanded-crops", required=True, type=Path)
    parser.add_argument("--expanded-reads", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    report = run(args)
    print(json.dumps({"kind": report["kind"], "ocr": report["ocr"],
                      "geometry": report["geometry"],
                      "historicalOcrRowsMatchingArchivedInputs":
                          report["historicalOcrRowsMatchingArchivedInputs"]},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
