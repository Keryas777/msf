#!/usr/bin/env python3
"""Replay the fast-model OCR evidence through the bounded visual candidate rankers."""
import argparse, base64, hashlib, io, json, os, subprocess, tempfile, threading, time
from pathlib import Path
from PIL import Image


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, c in enumerate(a, 1):
        nxt = [i]
        for j, d in enumerate(b):
            nxt.append(min(nxt[-1] + 1, row[j + 1] + 1, row[j] + (c != d)))
        row = nxt
    return row[-1]


def tree_pss():
    """Linux process-tree PSS in KiB, including this replay harness."""
    try:
        children = {}
        for entry in Path("/proc").iterdir():
            if not entry.name.isdigit():
                continue
            try:
                status = (entry / "status").read_text()
                parent = int(next(line.split()[1] for line in status.splitlines() if line.startswith("PPid:")))
                children.setdefault(parent, []).append(int(entry.name))
            except (OSError, StopIteration, ValueError):
                continue
        pids = [os.getpid()]
        for pid in pids:
            pids.extend(children.get(pid, []))
        values = []
        for pid in pids:
            try:
                lines = Path(f"/proc/{pid}/smaps_rollup").read_text().splitlines()
                values.append(int(next(line.split()[1] for line in lines if line.startswith("Pss:"))))
            except (OSError, StopIteration, ValueError):
                pass
        return sum(values) if values else None
    except OSError:
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("manifest", "images", "ocr", "native", "outline", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    outputs = [Path(str(args.output) + suffix) for suffix in ("-chromium.json", "-webkit.json", "-summary.json")]
    if any(p.exists() for p in outputs):
        raise ValueError("Output already exists")
    manifest = json.loads(args.manifest.read_text())
    browsers = json.loads(args.ocr.read_text())["browsers"]
    evidence = {b["name"]: {r["rank"]: r for r in b["rows"]} for b in browsers}
    jobs, labels = [], {}
    for cap in manifest["captures"]:
        source = args.images / cap["file"]
        if hashlib.sha256(source.read_bytes()).hexdigest() != cap["sha256"]:
            raise ValueError("Source hash mismatch")
        with Image.open(source) as image:
            for row in cap["rows"]:
                rank = row["rank"]
                x, y, xx, yy = row["rect"]
                crop = image.convert("RGB").crop((x, max(0, y-8), min(image.width, xx+80), min(image.height, yy+8)))
                buf = io.BytesIO()
                crop.save(buf, format="PNG")
                ocr = {}
                for name, records in evidence.items():
                    r = records[rank]
                    key = "v5-fast-explicit"
                    primary, secondary = (r["reads"][key+"-"+variant] for variant in ("primary", "asymmetric"))
                    ocr[name] = {"baseline": primary, "candidates": r["candidates"][key],
                        "reads": [{"text": primary, "variant": "baseline_rgb_primary"},
                                  {"text": secondary, "variant": "baseline_rgb_psm7"}]}
                jobs.append({"rank": rank, "png": base64.b64encode(buf.getvalue()).decode(), "ocr": ocr})
                labels[rank] = row["visualLabel"]
    if len(jobs) != 40:
        raise ValueError("Expected 40 fields")
    with tempfile.TemporaryDirectory(prefix="identity-candidate-") as tmp:
        jobfile = Path(tmp) / "jobs.json"
        jobfile.write_text(json.dumps(jobs))
        memory = {"beforeKiB": tree_pss(), "peakKiB": 0}
        stop = threading.Event()
        def monitor():
            while not stop.is_set():
                memory["peakKiB"] = max(memory["peakKiB"], tree_pss() or 0)
                stop.wait(1)
        thread = threading.Thread(target=monitor, daemon=True)
        thread.start()
        started = time.monotonic()
        try:
            subprocess.run(["node", str(Path(__file__).with_name("identity-multifont-browser.cjs")),
                            str(jobfile), str(args.native.resolve()), str(args.outline.resolve()),
                            str(args.output.resolve())], check=True)
        finally:
            stop.set()
            thread.join()
        memory["afterKiB"] = tree_pss()
        memory["elapsedMs"] = round((time.monotonic()-started)*1000)
    summary = {"processTree": memory, "scope": "Fixed historical crops; archived fast OCR, forced PSM 11 and 7; visual replay only", "browsers": {}}
    for name, output in zip(("chromium", "webkit"), outputs):
        rows = json.loads(output.read_text())["rows"]
        stats = {}
        for method in ("ocr", "single", "progressive", "suggestion"):
            count = dict(errors=0, exact=0, top5=0, coverage=0, correctChanges=0,
                         incorrectChanges=0, exactRegressions=0, abstentions=0, milliseconds=0)
            for row in rows:
                rank = row["rank"]
                expected = labels[rank]
                baseline = evidence[name][rank]["reads"]["v5-fast-explicit-primary"]
                if method == "ocr":
                    order = [baseline]
                    covered = evidence[name][rank]["candidates"]["v5-fast-explicit"]
                else:
                    result = row["single" if method == "suggestion" else method]
                    order = ([baseline if result["truncated"] else result["fusion"]["suggestions"]["combinedGate"]]
                             if method == "suggestion" else result["fusion"]["combined"])
                    covered = evidence[name][rank]["candidates"]["v5-fast-explicit"]
                    count["milliseconds"] += result["ms"]
                top = order[0] if order else baseline
                count["errors"] += distance(top, expected)
                count["exact"] += top == expected
                count["top5"] += expected in order[:5]
                count["coverage"] += expected in covered
                if method == "suggestion":
                    count["correctChanges"] += top != baseline and top == expected
                    count["incorrectChanges"] += top != baseline and top != expected
                    count["exactRegressions"] += baseline == expected and top != expected
                    count["abstentions"] += top == baseline
            count["cer"] = count["errors"] / sum(map(len, labels.values()))
            stats[method] = count
        summary["browsers"][name] = stats
    with outputs[-1].open("x") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    print(json.dumps(summary))


if __name__ == "__main__":
    main()
