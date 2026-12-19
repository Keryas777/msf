"""Publish compact official character traits for the static DD9 roster evaluator.

The Codex generation's per-character shards are authoritative. The public
characters.json catalogue contains only display cardTraits and is insufficient.
"""
import argparse
import json
from pathlib import Path


def build(root: Path) -> dict:
    base = root / "docs/data/msf-capabilities-explorer"
    manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
    generation = base / manifest["currentPath"]
    index = json.loads((generation / "characters.json").read_text(encoding="utf-8"))
    result = {}
    seen = set()
    for record in index["records"]:
        character_id = record["id"]
        if character_id in seen:
            raise ValueError(f"Duplicate Codex character: {character_id}")
        seen.add(character_id)
        path = generation / "characters" / (character_id + ".json")
        shard = json.loads(path.read_text(encoding="utf-8"))["character"]
        if shard.get("id") != character_id:
            raise ValueError(f"Codex character ID mismatch: {character_id}")
        # The playable catalog is independent of French presentations.
        # Accept the legacy official flag only for older shards without status.
        status = shard.get("status")
        is_official = (status.get("kind") == "official"
                       if isinstance(status, dict) else shard.get("official") is True)
        if not is_official or shard.get("playable") is not True:
            continue
        traits = shard.get("traits")
        if not isinstance(traits, list) or not traits or any(not isinstance(t, str) for t in traits):
            raise ValueError(f"Official character lacks verified traits: {character_id}")
        result[character_id] = sorted(set(traits))
    event_path = root / "docs/data/dd-event-character-traits.json"
    if event_path.exists():
        event_data = json.loads(event_path.read_text(encoding="utf-8"))
        if event_data.get("schemaVersion") != 1 or not isinstance(event_data.get("characters"), dict):
            raise ValueError("Invalid official event trait catalogue")
        for character_id, event_traits in event_data["characters"].items():
            if not isinstance(event_traits, list) or any(not isinstance(tag, str) or not tag for tag in event_traits):
                raise ValueError(f"Invalid event traits for {character_id}")
            if character_id in result:
                result[character_id] = sorted(set(result[character_id]) | set(event_traits))
    if not result:
        raise ValueError("Empty playable Codex catalog")
    return {
        "schemaVersion": 1,
        "sourcePayloadSetChecksum": manifest["currentPayloadSetChecksum"],
        "characters": dict(sorted(result.items())),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    target = root / "docs/data/dd-character-traits.json"
    content = json.dumps(build(root), ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
    if args.check:
        if not target.exists() or target.read_text(encoding="utf-8") != content:
            raise SystemExit("DD character traits are stale; rebuild them")
    else:
        target.write_text(content, encoding="utf-8")


if __name__ == "__main__":
    main()
