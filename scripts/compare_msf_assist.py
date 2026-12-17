"""Compare two normalized Codex documents by stable operation and context IDs."""
import argparse
from collections import Counter
import json
from pathlib import Path


def compare(before, after):
    old = {item["id"]: item for item in before["operations"]}
    new = {item["id"]: item for item in after["operations"]}
    removed = sorted(old.keys() - new.keys())
    added = [new[key] for key in sorted(new.keys() - old.keys())]
    changed = [key for key in sorted(old.keys() & new.keys()) if old[key] != new[key]]
    old_contexts = {item["id"]: item for item in before["contexts"]}
    new_contexts = {item["id"]: item for item in after["contexts"]}
    return {
        "operationsBefore": len(old), "operationsAfter": len(new),
        "removedOperationIds": removed,
        "addedByKind": dict(sorted(Counter(item["kind"] for item in added).items())),
        "changedOperationIds": changed,
        "removedContextIds": sorted(old_contexts.keys() - new_contexts.keys()),
        "addedContextCount": len(new_contexts.keys() - old_contexts.keys()),
        "changedExistingContextIds": sorted(key for key in old_contexts.keys() & new_contexts.keys()
                                            if old_contexts[key] != new_contexts[key]),
        "abilityIdsUnchanged": {a["id"] for a in before["abilities"]} == {a["id"] for a in after["abilities"]},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    args = parser.parse_args()
    print(json.dumps(compare(json.loads(args.before.read_bytes()), json.loads(args.after.read_bytes())),
                     ensure_ascii=False, indent=2, sort_keys=True))
