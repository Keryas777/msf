#!/usr/bin/env python3
"""Compare OCR and rendered scores on exactly the same frozen hypotheses.

Input and output contain private text. Labels are used solely for evaluation.
"""
import argparse
import json
from pathlib import Path
from importlib.util import module_from_spec, spec_from_file_location

spec = spec_from_file_location("render_study", Path(__file__).with_name("identity-render-sequence-study.py"))
study = module_from_spec(spec)
spec.loader.exec_module(study)


def family(variant):
    return ("rgb" if variant.startswith("baseline_rgb") else
            "binary" if variant.startswith(("otsu_", "local_bright", "local_dark")) else
            "channel" if variant.startswith("green_") else "gray")


def run(render, ocr):
    rows = {}
    for item in ocr["rows"]:
        if item.get("protocol") == "expanded-history":
            rows.setdefault(item["rank"], []).append(item)
    summaries, details = {}, []
    for item in render["details"]:
        candidates = item["scores"]
        support = {}
        for reading in rows.get(item["rank"], []):
            support.setdefault(reading.get("text", ""), set()).add(family(reading.get("variant", "")))
        baseline = item["baseline"]
        # Stable ties retain the original OCR baseline, then generation order.
        ocr_order = sorted(candidates, key=lambda r: (-len(support.get(r["text"], ())), r["text"] != baseline))
        visual_order = sorted(candidates, key=lambda r: -r["full"])
        def ranks(order):
            result, i = {}, 0
            while i < len(order):
                j = i + 1
                while j < len(order) and order[j][0] == order[i][0]:
                    j += 1
                for _, text in order[i:j]:
                    result[text] = (i + 1 + j) / 2
                i = j
            return result
        o = ranks(sorted([(-len(support.get(r["text"], ())), r["text"]) for r in candidates]))
        v = ranks(sorted([(-r["full"], r["text"]) for r in candidates]))
        combined = sorted(candidates, key=lambda r: -(1/(60+o[r["text"]]) + 1/(60+v[r["text"]])))
        orders = {"ocr": ocr_order, "visual": visual_order, "combined": combined}
        by_text = {r["text"]: r for r in candidates}
        base_visual = by_text.get(baseline, {}).get("full")
        def visual_gate(proposal):
            return proposal if (base_visual is not None and
                by_text[proposal]["full"] > base_visual + 0.05 and
                len(support.get(proposal, ())) >= 2) else baseline
        suggestions = {
            "visualGate": visual_gate(visual_order[0]["text"]) if visual_order else baseline,
            "combinedGate": visual_gate(combined[0]["text"]) if combined else baseline,
            "ocrGate": (ocr_order[0]["text"] if ocr_order and
                len(support.get(ocr_order[0]["text"], ())) >= 2 and
                len(support.get(ocr_order[0]["text"], ())) > len(support.get(baseline, ())) else baseline)
        }
        # Freeze rankings before accessing the reference label.
        expected = item["expected"]
        result = {"rank": item["rank"], "expected": expected, "baseline": baseline,
                  "covered": item["covered"], "suggestions": suggestions, "rankings": {k: [r["text"] for r in order] for k, order in orders.items()}}
        details.append(result)
    total = sum(len(r["expected"]) for r in details)
    for method in ("ocr", "visual", "combined"):
        errors = exact = top5 = gained = lost = corrected = introduced = 0
        for row in details:
            order = row["rankings"][method]
            proposal = order[0] if order else ""
            errors += study.distance(proposal, row["expected"])
            exact += proposal == row["expected"]
            top5 += row["expected"] in order[:5]
            gained += row["baseline"] != row["expected"] and proposal == row["expected"]
            lost += row["baseline"] == row["expected"] and proposal != row["expected"]
            old = study.error_positions(row["baseline"], row["expected"])
            new = study.error_positions(proposal, row["expected"])
            corrected += len(old-new)
            introduced += len(new-old)
        summaries[method] = dict(errors=errors, cer=errors/total if total else None, exact=exact,
            top5=top5, oracleExact=sum(r["covered"] for r in details), exactGained=gained,
            exactLost=lost, correctedErrorSlots=corrected, introducedErrorSlots=introduced,
            automaticAccepted=0, automaticAbstentions=len(details))
    gates = {}
    for method in ("visualGate", "combinedGate", "ocrGate"):
        changed = [r for r in details if r["suggestions"][method] != r["baseline"]]
        gates[method] = dict(proposedChanges=len(changed),
            errors=sum(study.distance(r["suggestions"][method], r["expected"]) for r in details),
            exact=sum(r["suggestions"][method] == r["expected"] for r in details),
            exactGained=sum(r["baseline"] != r["expected"] and r["suggestions"][method] == r["expected"] for r in details),
            exactLost=sum(r["baseline"] == r["expected"] and r["suggestions"][method] != r["expected"] for r in details),
            improved=sum(study.distance(r["suggestions"][method], r["expected"]) < study.distance(r["baseline"], r["expected"]) for r in changed),
            worsened=sum(study.distance(r["suggestions"][method], r["expected"]) > study.distance(r["baseline"], r["expected"]) for r in changed),
            automaticAccepted=0, automaticAbstentions=len(details))
    return dict(kind="private-render-ranking-ablation-v1", labelsUnicodeVerified=False,
        parameters={"combined": "equal reciprocal rank k=60", "ocr": "distinct preprocessing families",
                    "warning": "Correlated OCR families are not independent evidence"},
        names=len(details), scalars=total, summary=summaries, reviewGates=gates, details=details)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("render", "ocr", "output"):
        parser.add_argument("--"+key, required=True)
    args = parser.parse_args()
    read = lambda path: json.loads(Path(path).read_text(encoding="utf-8"))
    report = run(read(args.render), read(args.ocr))
    Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
