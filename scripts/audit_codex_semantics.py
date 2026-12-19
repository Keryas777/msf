"""Compare Codex projections with source structures and a baseline generation."""
import argparse
import collections
import json
from pathlib import Path

from scripts.msf_capabilities_explorer_builder.semantic import condition_text, target_text, trigger_text


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def projections(root):
    manifest = read(root / "manifest.json")
    generation = root / manifest["currentPath"]
    result = {}
    phases = set()
    for path in sorted((generation / "characters").glob("*.json")):
        character = read(path)
        for ability in character.get("abilities", []):
            phases.update((ability["id"], phase["id"]) for phase in ability.get("presentation", {}).get("playerPhases", []))
            for op in ability.get("operations", []):
                result[op["id"]] = op
        for group in character.get("technicalContexts", []):
            for op in group.get("operations", []):
                result[op["id"]] = op
    return manifest, result, phases


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--baseline", type=Path, default=Path("docs/data/msf-capabilities-explorer"))
    parser.add_argument("--indexed", type=Path, default=Path("data/msf-capabilities/indexed"))
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    base_manifest, before, old_phases = projections(args.baseline)
    candidate_manifest, after, new_phases = projections(args.candidate)
    operations = read(args.indexed / "operations.json")["records"]
    contexts = read(args.indexed / "contexts.json")["records"]
    groups = collections.defaultdict(lambda: {"occurrences": set(), "characters": set(), "abilities": set(),
                                             "qualified": set(), "unqualified": set(), "changed": set()})

    def add(family, key, op, qualified, changed):
        group = groups[family + "/" + key]
        group["occurrences"].add(op["operationId"])
        group["characters"].add(op["characterId"])
        group["abilities"].add(op["abilityId"])
        group["qualified" if qualified else "unqualified"].add(op["operationId"])
        if changed:
            group["changed"].add(op["operationId"])

    for key, op in operations.items():
        old, new = before.get(key, {}), after.get(key, {})
        for condition in op.get("conditions", []):
            expression = condition.get("expression")
            shape = "+".join(sorted(expression)) if isinstance(expression, dict) else "unknown"
            add("condition", shape, op, bool(condition_text(expression)), old.get("conditions") != new.get("conditions"))
        assist = op.get("assist")
        entry = assist.get("sourceEntry") if isinstance(assist, dict) else None
        assist_condition = entry.get("apply_if") if isinstance(entry, dict) else None
        if isinstance(assist_condition, dict):
            shape = "+".join(sorted(assist_condition))
            add("assist_condition", shape, op, bool(condition_text(assist_condition)),
                old.get("conditions") != new.get("conditions"))
        target = (op.get("target") or {}).get("value")
        if isinstance(target, dict) and target:
            shape = str(target.get("type") or "unspecified") + "/" + str(target.get("relation") or "unspecified")
            add("target", shape, op, bool(target_text(target)), old.get("target") != new.get("target"))
        execution = ((contexts.get(op.get("contextId")) or {}).get("object") or {}).get("execution") or {}
        if execution.get("trigger"):
            shape = str(execution["trigger"]) + "/" + str((execution.get("triggerFor") or {}).get("relationship") or "unspecified")
            add("trigger", shape, op, bool(trigger_text(execution)), old.get("trigger") != new.get("trigger"))

    report = {
        "description": "Comptages par identifiant d’opération distinct dans chaque famille. Qualification indique une formulation reconnue par le registre, pas une preuve d’exécution.",
        "baseline": base_manifest["currentPayloadSetChecksum"],
        "candidate": candidate_manifest["currentPayloadSetChecksum"],
        "sourceOperations": len(operations),
        "projectionIds": {"before": len(before), "after": len(after), "removed": sorted(before.keys() - after.keys()),
                          "added": sorted(after.keys() - before.keys())},
        "phaseIds": {"before": len(old_phases), "after": len(new_phases), "removed": len(old_phases - new_phases),
                     "added": len(new_phases - old_phases)},
        "mechanicLinkChanges": [
            {"operationId": key, "removed": sorted(set(before[key]["mechanicIds"]) - set(after[key]["mechanicIds"])),
             "added": sorted(set(after[key]["mechanicIds"]) - set(before[key]["mechanicIds"]))}
            for key in sorted(before.keys() & after.keys())
            if before[key]["mechanicIds"] != after[key]["mechanicIds"]
        ],
        "families": {key: {**{name: len(values) for name, values in group.items()},
                           "exampleOperationIds": sorted(group["occurrences"])[:3]}
                     for key, group in sorted(groups.items())},
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("baseline", "candidate", "sourceOperations", "projectionIds")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
