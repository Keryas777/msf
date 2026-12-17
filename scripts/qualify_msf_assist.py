"""Build and verify a private Codex candidate without changing public manifests."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from scripts.msf_capabilities_parser.parser import parse_sources, serialize_mechanics
from scripts.msf_capabilities_normalizer.normalizer import normalize_mechanics, serialize_capabilities
from scripts.msf_capabilities_indexer.indexer import build_artifact_bytes
from scripts.msf_capabilities_web_publisher.publisher import publish
from scripts.msf_capabilities_explorer_builder.builder import (
    DEFAULT_PRESENTATIONS, DEFAULT_PORTRAITS, DEFAULT_SOURCE_MANIFEST,
    build_explorer, check_explorer,
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="Fresh candidate directory")
    parser.add_argument("--verify", action="store_true", help="Regenerate and compare every explorer byte")
    args = parser.parse_args()
    root = Path.cwd()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        raise SystemExit("Le répertoire de sortie doit être vide.")
    with tempfile.TemporaryDirectory(prefix="msf-assist-") as directory:
        work = Path(directory)
        for relative in (DEFAULT_PRESENTATIONS, DEFAULT_PORTRAITS, DEFAULT_SOURCE_MANIFEST):
            target = work / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(root / relative, target)
        raw = root / "data/msf-capabilities/raw"
        parsed = parse_sources(raw / "characters.json", raw / "procs.json")
        # Source filenames are part of stable IDs. Use repository-relative paths.
        # parse_sources records the basename, as in the regular pipeline.
        normalized = normalize_mechanics(parsed, mechanics_payload=serialize_mechanics(parsed))
        payload = serialize_capabilities(normalized)
        normalized_path = work / "capabilities.json"
        normalized_path.write_bytes(payload)
        checksum = hashlib.sha256(payload).hexdigest()
        _, artifacts = build_artifact_bytes(normalized, capabilities_checksum=checksum)
        index = work / "index"
        index.mkdir()
        for name, data in artifacts.items():
            (index / name).write_bytes(data)
        del parsed, normalized, payload, artifacts
        publish(index, work / "docs/data/msf-capabilities")
        candidate = output / "explorer"
        result = build_explorer(work, output_root=candidate)
        if args.verify:
            check_explorer(work, output_root=candidate)
        subprocess.run([sys.executable, "-m", "scripts.audit_msf_assist", "--normalized",
                        str(normalized_path), "--output", str(output / "audit.json"),
                        "--indexed-spawns", str(index / "spawns.json"),
                        "--jsonl", str(output / "structures.jsonl")], check=True)
        subprocess.run([sys.executable, "-m", "scripts.validate_msf_assist",
                        "--normalized", str(normalized_path), "--explorer", str(candidate),
                        "--output", str(output / "validation.json")], check=True)
        summary = {"generation": result.payload_set_checksum, "counts": result.counts,
                   "payloadBytes": sum(result.payload_sizes.values()),
                   "payloadFiles": len(result.payload_sizes), "verified": args.verify}
        (output / "qualification.json").write_text(json.dumps(summary, indent=2, sort_keys=True) + "\n")
        print(json.dumps(summary, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
