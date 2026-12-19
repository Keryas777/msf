#!/usr/bin/env python3
"""Replay the complete experimental Identity candidate on fixed private development crops."""
import argparse, base64, hashlib, importlib.util, io, json, subprocess, tempfile, threading, time
from pathlib import Path
from PIL import Image

spec = importlib.util.spec_from_file_location("benchmark", Path(__file__).with_name("identity-candidate-benchmark.py"))
benchmark = importlib.util.module_from_spec(spec)
spec.loader.exec_module(benchmark)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("preview", "manifest", "images", "native", "outline", "output"):
        parser.add_argument("--"+name, type=Path, required=True)
    a = parser.parse_args()
    raw = Path(str(a.output)+"-raw.json")
    summary_path = Path(str(a.output)+"-summary.json")
    if raw.exists() or summary_path.exists():
        raise ValueError("Output already exists")
    manifest = json.loads(a.manifest.read_text())
    jobs, labels = [], {}
    for cap in manifest["captures"]:
        source = a.images / cap["file"]
        if hashlib.sha256(source.read_bytes()).hexdigest() != cap["sha256"]:
            raise ValueError("Source hash mismatch")
        with Image.open(source) as image:
            for row in cap["rows"]:
                x, y, xx, yy = row["rect"]
                crop = image.convert("RGB").crop((x, max(0,y-8), min(image.width,xx+80), min(image.height,yy+8)))
                buf=io.BytesIO()
                crop.save(buf,format="PNG")
                jobs.append({"rank":row["rank"],"png":base64.b64encode(buf.getvalue()).decode()})
                labels[row["rank"]]=row["visualLabel"]
    if len(jobs)!=40:
        raise ValueError("Expected 40 fields")
    with tempfile.TemporaryDirectory(prefix="identity-live-") as directory:
        jobfile=Path(directory)/"jobs.json"
        jobfile.write_text(json.dumps(jobs))
        memory={"beforeKiB":benchmark.tree_pss(),"peakKiB":0}
        stop=threading.Event()
        def monitor():
            while not stop.is_set():
                memory["peakKiB"]=max(memory["peakKiB"],benchmark.tree_pss() or 0)
                stop.wait(1)
        thread=threading.Thread(target=monitor,daemon=True)
        thread.start()
        started=time.monotonic()
        try:
            subprocess.run(["node",str(Path(__file__).with_name("identity-candidate-browser.cjs")),
                str(a.preview.resolve()),str(jobfile),str(a.native.resolve()),str(a.outline.resolve()),str(raw.resolve())],check=True)
        finally:
            stop.set()
            thread.join()
        memory["afterKiB"]=benchmark.tree_pss()
        memory["elapsedMs"]=round((time.monotonic()-started)*1000)
    reports=json.loads(raw.read_text())
    summary={"scope":"Fixed historical crops, real candidate OCR and ranking; visual references local",
             "processTree":memory,"browsers":{}}
    for browser in reports:
        stats={}
        for method in ("ocr","single","progressive","suggestion"):
            count=dict(errors=0,exact=0,top5=0,coverage=0,correctChanges=0,incorrectChanges=0,
                       exactRegressions=0,abstentions=0,visualMs=0)
            for row in browser["rows"]:
                expected,baseline=labels[row["rank"]],row["baseline"]
                if method=="ocr":
                    order=[baseline]
                    candidates=[baseline]
                else:
                    mode=row["modes"]["single" if method=="suggestion" else method]
                    order=[mode["suggestion"] or baseline] if method=="suggestion" else mode["combined"]
                    candidates=mode["combined"]
                    count["visualMs"]+=mode["ms"]
                top=order[0] if order else baseline
                count["errors"]+=benchmark.distance(top,expected)
                count["exact"]+=top==expected
                count["top5"]+=expected in order[:5]
                count["coverage"]+=expected in candidates
                if method=="suggestion":
                    count["correctChanges"]+=top!=baseline and top==expected
                    count["incorrectChanges"]+=top!=baseline and top!=expected
                    count["exactRegressions"]+=baseline==expected and top!=expected
                    count["abstentions"]+=top==baseline
            count["cer"]=count["errors"]/sum(map(len,labels.values()))
            stats[method]=count
        stats["firstProposalMs"]=sum(r["firstMs"] for r in browser["rows"])
        stats["ocrReads"]=sum(r["reads"] for r in browser["rows"])
        summary["browsers"][browser["name"]]=stats
    with summary_path.open("x") as f:
        json.dump(summary,f,indent=2)
        f.write("\n")
    print(json.dumps(summary))


if __name__=="__main__":
    main()
