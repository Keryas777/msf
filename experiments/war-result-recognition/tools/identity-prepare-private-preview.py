#!/usr/bin/env python3
"""Build a local, allowlisted preview bundle. Never contacts or deploys to Cloudflare."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("dependencies", "traineddata", "output"):
        parser.add_argument("--"+name, type=Path, required=True)
    parser.add_argument("--identity-fast-model", type=Path, help="Optional pinned, uncompressed Apache-2.0 eng model")
    parser.add_argument("--identity-model-license", type=Path, help="Apache-2.0 license text for the optional model")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    docs = root / "docs"
    output = args.output.resolve()
    if output == root or root in output.parents or output.exists():
        raise ValueError("Choose a new directory outside the repository")
    if not args.traineddata.name.endswith(".traineddata.gz"):
        raise ValueError("Expected a licensed gzip English traineddata file")
    html = (docs / "war-results-vision.html").read_text(encoding="utf-8")
    assets = set(re.findall(r'(?:src|href)="\./([A-Za-z0-9._-]+\.(?:js|css))(?:\?[^"]*)?"', html))
    if not assets or any(not re.fullmatch(r"[A-Za-z0-9._-]+\.(?:js|css)", a) for a in assets):
        raise ValueError("Unexpected page asset")
    sources = {"index.html": None, **{name: docs/name for name in assets}}
    deps = args.dependencies.resolve()
    tesseract = deps / "tesseract.js"
    core = deps / "tesseract.js-core"
    for package in (tesseract, core):
        if json.loads((package/"package.json").read_text())["version"] != "5.0.0":
            raise ValueError("Expected pinned Tesseract 5.0.0")
    sources.update({"ocr/tesseract.min.js":tesseract/"dist/tesseract.min.js",
                    "ocr/worker.min.js":tesseract/"dist/worker.min.js",
                    "ocr/eng.traineddata.gz":args.traineddata.resolve(),
                    "licenses/tesseract-js.txt":tesseract/"LICENSE.md",
                    "licenses/tesseract-core.txt":core/"LICENSE"})
    if args.identity_fast_model:
        model = args.identity_fast_model.resolve()
        if (not model.is_file() or model.stat().st_size != 4113088 or
            hashlib.sha256(model.read_bytes()).hexdigest() !=
            "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"):
            raise ValueError("Unexpected identity model")
        if not args.identity_model_license or "Apache License" not in args.identity_model_license.read_text():
            raise ValueError("Apache license text required for identity model")
        sources["ocr/identity/eng.traineddata"] = model
        sources["licenses/tessdata-fast-apache-2.txt"] = args.identity_model_license.resolve()
    elif args.identity_model_license:
        raise ValueError("Identity license requires an identity model")
    for file in core.iterdir():
        if re.fullmatch(r"tesseract-core(?:-simd)?(?:-lstm)?\.wasm(?:\.js)?",file.name):
            sources["ocr/core/"+file.name] = file
    for target, source in sources.items():
        if source is not None and (not source.is_file() or source.is_symlink()):
            raise ValueError("Missing or linked asset: "+target)
    output.mkdir(mode=0o700,parents=True)
    for target, source in sources.items():
        if source is None:
            continue
        dest=output/target;dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,dest)
    config = ('window.WarResultsOcrAssets=Object.freeze({scriptPath:"./ocr/tesseract.min.js",'
              'workerPath:"./ocr/worker.min.js",corePath:location.origin+"/ocr/core",'
              'langPath:location.origin+"/ocr"});\n')
    if args.identity_fast_model:
        config += ('window.WarResultsIdentityCandidateAssets=Object.freeze({version:"fast-bicubic-v1",'
                   'modelPath:"./ocr/identity/eng.traineddata"});\n')
        (output/"licenses/tessdata-fast-notice.txt").write_text(
            "English model from tesseract-ocr/tessdata_fast, revision "
            "87416418657359cb625c412a48b6e1d6d41c29bd. Apache License 2.0.\n", encoding="utf-8")
    (output/"identity-preview-ocr-config.js").write_text(config,encoding="utf-8")
    html = html.replace('<script src="./war-results-vision-engine.js',
                        '<script src="./identity-preview-ocr-config.js" defer></script>\n  <script src="./war-results-vision-engine.js')
    (output/"index.html").write_text(html,encoding="utf-8")
    (output/"_headers").write_text(
        "/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n"
        "  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n"
        "  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
        "worker-src 'self' blob:; connect-src 'self' blob:; img-src 'self' blob: data:; "
        "style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'\n",
        encoding="utf-8")
    hashes = {str(f.relative_to(output)):hashlib.sha256(f.read_bytes()).hexdigest()
              for f in sorted(output.rglob("*")) if f.is_file()}
    # Keep the inventory outside the served tree.
    output.with_name(output.name+"-sha256.json").write_text(json.dumps(hashes,indent=2)+"\n",encoding="utf-8")
    print(f"Prepared {len(hashes)} local files. No deployment performed.")


if __name__ == "__main__":
    main()
