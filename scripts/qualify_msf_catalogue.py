"""Qualify an isolated playable catalog candidate against the published baseline."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

from scripts.build_dd_character_traits import build


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def generation(root):
    manifest = read(root / "manifest.json")
    directory = root / manifest["currentPath"]
    inventory = directory / "generation-manifest.json"
    assert hashlib.sha256(inventory.read_bytes()).hexdigest() == manifest["generationManifest"]["sha256"]
    data = read(inventory)
    assert data["payloadSetChecksum"] == manifest["currentPayloadSetChecksum"]
    for entry in data["payloads"]:
        payload = (directory / entry["path"]).read_bytes()
        assert len(payload) == entry["sizeBytes"], entry["path"]
        assert hashlib.sha256(payload).hexdigest() == entry["sha256"], entry["path"]
    return directory, data


def operations(directory):
    result = {}
    for path in (directory / "characters").glob("*.json"):
        shard = read(path)
        for group in shard["abilities"] + shard["technicalContexts"]:
            for operation in group.get("operations", []):
                key = operation["id"]
                if key in result:
                    raise ValueError(f"Duplicate operation: {key}")
                result[key] = operation
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, default=Path("docs/data/msf-capabilities-explorer"))
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    before, bm = generation(args.baseline)
    after, am = generation(args.candidate)
    old_ops, new_ops = operations(before), operations(after)
    assert old_ops == new_ops, "Projected operations changed"
    old_cards = {r["id"] for r in read(before / "characters.json")["records"]}
    cards = read(after / "characters.json")["records"]
    ids = {r["id"] for r in cards}
    assert len(ids) == len(cards)
    shards = {p.stem: read(p)["character"] for p in (after / "characters").glob("*.json")}
    assert ids == {k for k, v in shards.items() if v["playable"] is True}
    assert all(shards[k]["status"]["kind"] == "official" for k in ids)
    assert old_cards <= ids, "A previously playable card disappeared"
    search = read(after / "search.json")["records"]
    assert {r["id"] for r in search if r.get("kind") == "character"} == ids
    assist_before = read(before / "mechanics/action-assist.json")
    assist_after = read(after / "mechanics/action-assist.json")
    assert [(f["id"], f["occurrenceCount"]) for f in assist_before["facets"]] == [
        (f["id"], f["occurrenceCount"]) for f in assist_after["facets"]]
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        data = root / "docs/data"
        data.mkdir(parents=True)
        (data / "msf-capabilities-explorer").symlink_to(args.candidate.resolve(), target_is_directory=True)
        event = args.root / "docs/data/dd-event-character-traits.json"
        if event.exists():
            (data / event.name).symlink_to(event.resolve())
        dd = build(root)
    previous = read(args.root / "docs/data/dd-character-traits.json")["characters"]
    current = dd["characters"]
    assert all(current.get(k) == v for k, v in previous.items()), "Existing DD traits changed"
    assert set(current) == ids
    report = {
        "baseline": bm["payloadSetChecksum"], "candidate": am["payloadSetChecksum"],
        "beforeCounts": bm["counts"], "afterCounts": am["counts"],
        "addedCharacters": sorted(ids - old_cards), "removedCharacters": sorted(old_cards - ids),
        "unchangedOperations": len(new_ops), "ddAdded": sorted(set(current) - set(previous)),
        "ddRemoved": sorted(set(previous) - set(current)), "ddCount": len(current),
        "assistFacets": [{"id": f["id"], "occurrences": f["occurrenceCount"]} for f in assist_after["facets"]],
        "baselineBytes": sum(p["sizeBytes"] for p in bm["payloads"]),
        "candidateBytes": sum(p["sizeBytes"] for p in am["payloads"]),
    }
    for name, value in (("qualification.json", report), ("dd-character-traits.json", dd)):
        (args.output / name).write_text(json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
