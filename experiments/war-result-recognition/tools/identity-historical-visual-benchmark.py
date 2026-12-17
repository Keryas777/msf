#!/usr/bin/env python3
"""Replay the browser visual comparator on private historical development crops.

All paths and detailed outputs are local. Labels and archived scores are used
only after JavaScript scoring. Requires Pillow and Node.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import time
from PIL import Image


def distance(a, b):
    row = list(range(len(b)+1))
    for i, ca in enumerate(a, 1):
        next_row = [i]
        for j, cb in enumerate(b):
            next_row.append(min(next_row[-1]+1, row[j+1]+1, row[j]+(ca != cb)))
        row = next_row
    return row[-1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("manifest", "images", "native", "render", "output"):
        parser.add_argument("--"+key, type=Path, required=True)
    args = parser.parse_args()
    load = lambda path: json.loads(path.read_text(encoding="utf-8"))
    manifest, archived = load(args.manifest), load(args.render)
    refs = {r["rank"]: r for r in archived["details"]}
    jobs, labels = [], {}
    for capture in manifest["captures"]:
        path = args.images / capture["file"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != capture["sha256"]:
            raise ValueError("Source hash mismatch")
        with Image.open(path) as image:
            if image.size != (capture["width"], capture["height"]):
                raise ValueError("Source dimensions mismatch")
            for row in capture["rows"]:
                rank = row["rank"]
                # Expanded historical witness, right 80 and vertical 8 pixels.
                x0,y0,x1,y1 = row["rect"]
                crop = image.convert("RGBA").crop((x0,max(0,y0-8),min(image.width,x1+80),min(image.height,y1+8)))
                reference = refs[rank]
                labels[rank] = reference
                jobs.append(dict(rank=rank, width=crop.width, height=crop.height,
                                 data=list(crop.tobytes()), texts=[r["text"] for r in reference["scores"]]))
    if len(jobs) != 40 or len(labels) != 40:
        raise ValueError("Expected 40 distinct development fields")
    script = Path(__file__).with_name("identity-historical-visual-runner.cjs")
    start = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="identity-visual-") as directory:
        path = Path(directory) / "jobs.json"
        path.write_text(json.dumps(jobs, separators=(",", ":")))
        proc = subprocess.run(["node", str(script), str(args.native.resolve()), str(path)],
                              text=True, capture_output=True)
        if proc.returncode:
            raise RuntimeError(proc.stderr[-3000:])
    rows = json.loads(proc.stdout)
    detail, errors, exact, top5, covered, mismatch, delta_sum = [], 0, 0, 0, 0, 0, 0
    for row in rows["rows"]:
        ref = labels[row["rank"]]
        expected = ref["expected"]
        archived_scores = {r["text"]: r["full"] for r in ref["scores"]}
        scores = row["scores"]
        ordered = sorted(scores, key=lambda r: -r["full"])
        proposal = ordered[0]["text"] if ordered else ""
        diffs = [abs(r["full"]-archived_scores[r["text"]]) for r in scores if r["text"] in archived_scores]
        mismatch += sum(d > 1e-6 for d in diffs)
        delta_sum += sum(diffs)
        errors += distance(proposal, expected)
        exact += proposal == expected
        top5 += expected in [r["text"] for r in ordered[:5]]
        covered += expected in ref["scores"][0:0] or expected in archived_scores
        detail.append(dict(rank=row["rank"], proposal=proposal, expected=expected,
                           archivedTop=ref["rankings"]["full"][0] if ref["rankings"]["full"] else "",
                           maxScoreDelta=max(diffs, default=None), scored=len(scores),
                           milliseconds=row["milliseconds"]))
    scalars = sum(len(r["expected"]) for r in detail)
    report = dict(kind="private-historical-visual-replay-v1", names=len(detail), scalars=scalars,
                  errors=errors, cer=errors/scalars, exact=exact, top5=top5, covered=covered,
                  scoreDifferencesAbove1e6=mismatch, sumAbsoluteScoreDifference=delta_sum,
                  elapsedSeconds=time.monotonic()-start, nodePeakRssKiB=rows["peakRssKiB"],
                  scope="Historical candidate strings; no OCR word boxes supplied; no shear. Labels provisional.",
                  details=detail)
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(report, output, ensure_ascii=False, indent=2)
    print(json.dumps({k:v for k,v in report.items() if k != "details"}))


if __name__ == "__main__":
    main()
