"""Inventory assist-related source structures and reconcile them with operations.

Run after the parser and normalizer. Optional JSONL includes every source pointer.
The inventory is structural and never treats a key count as a gameplay count.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path

ROOT = Path("data/msf-capabilities")
CORPUS = (
    "Echo", "Annihilus", "BlackPantherShuri", "Darkstar", "Dormammu", "Gorr",
    "Groot", "MorganLeFay", "SheHulk", "TheHood", "Void", "Yelena",
    "DarkBeast", "Nebula", "OldManLogan", "PeterBParker", "Knull", "Sentry",
    "Bullseye", "MadelynePryor", "Mystique", "Taskmaster", "AntMan", "Cable",
    "CaptainAmericaWW2",
)


def pointer(parent, key):
    return parent + "/" + str(key).replace("~", "~0").replace("/", "~1")


def digest(value):
    data = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(data).hexdigest()


def structure_name(key, value):
    if key in {"assist", "passive_assist", "assist_call_pct", "assist_attack_pct",
               "assist_nonattack_pct", "can_trigger_on_assist", "canTriggerOnAssist",
               "safety", "safety_empower", "counter", "counter_empower"}:
        return key
    if key == "stat" and value in ("assist_attack_pct", "assist_nonattack_pct"):
        return "stat:" + value
    if isinstance(value, str) and value == "AssistNow":
        return "effect:AssistNow"
    if isinstance(value, str) and "assist" in value.lower() and key not in {"visualid"}:
        return "reference:" + key
    if "assist" in str(key).lower() and key not in {"assist"}:
        return "key:" + str(key)
    return None


def walk(node, path, entity):
    if isinstance(node, dict):
        for key, value in node.items():
            child = pointer(path, key)
            name = structure_name(key, value)
            if name:
                yield entity, child, name, value
            yield from walk(value, child, entity)
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from walk(value, pointer(path, index), entity)


def reconcile(path, name, value, by_pointer, assist_roots):
    # Only associate the source node with an assist operation when the
    # operation's own source pointer covers this node.
    current = path
    matches = []
    while current:
        matches.extend(by_pointer.get(current, []))
        current = current.rsplit("/", 1)[0]
    if name == "assist":
        matches.extend(assist_roots.get(path, []))
    relevant = [op for op in matches if op.get("mechanicFamily") == "assist"
                or (op.get("kind") == "effect_apply" and
                    (op.get("effect") or {}).get("effectId") == "AssistNow")]
    if name == "effect:AssistNow":
        relevant = [op for op in relevant if op.get("kind") == "effect_apply"
                    and op.get("source", {}).get("valuePointer") == path]
    if relevant and not name.startswith(("safety", "counter")):
        types = sorted({op.get("assist", {}).get("type", "ready") for op in relevant})
        return "operation:" + "+".join(types), sorted(op["id"] for op in relevant)
    if name.startswith("safety") or name == "counter_empower":
        return "technical_variant", []
    if name == "assist" and not name.startswith("stat:"):
        return "empty_structure" if value == {} else "preserved", []
    if name == "counter":
        return "technical_variant" if isinstance(path, str) and path.count("/") == 3 else "control_flag", []
    if name.startswith("stat:") or name == "assist_call_pct":
        return "preserved_or_unresolved", []
    return "preserved_reference_or_control", []


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--normalized", type=Path, default=ROOT / "normalized/capabilities.json")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--jsonl", type=Path)
    parser.add_argument("--indexed-spawns", type=Path, default=ROOT / "indexed/spawns.json")
    args = parser.parse_args()
    raw_bytes = (ROOT / "raw/characters.json").read_bytes()
    raw = json.loads(raw_bytes)["Data"]
    normalized = json.loads(args.normalized.read_bytes()) if args.normalized.exists() else {}
    by_pointer = defaultdict(list)
    assist_roots = defaultdict(list)
    for op in normalized.get("operations", []):
        source = op.get("source", {})
        if source.get("file", "").endswith("characters.json"):
            path = source.get("valuePointer", "")
            by_pointer[path].append(op)
            if op.get("mechanicFamily") == "assist" and "/assist/" in path:
                assist_roots[path.split("/assist/", 1)[0] + "/assist"].append(op)
    portraits = {item["id"]: item for item in json.loads(
        Path("docs/data/msf-characters.json").read_bytes())}
    official = {item["id"] for item in json.loads(
        (ROOT / "raw/msf-character-abilities-fr.json").read_bytes())}
    from scripts.msf_capabilities_explorer_builder.builder import _entity_status
    spawn_records = (json.loads(args.indexed_spawns.read_bytes()).get("records", {})
                     if args.indexed_spawns.exists() else {})
    spawned = {item.get("spawnedCharacterId") for record in spawn_records.values()
               for item in record.get("pool", [])
               if item.get("characterJoin", {}).get("method") == "exact"}
    counts, entities, shapes, treatments = Counter(), defaultdict(set), defaultdict(Counter), Counter()
    proc_inventory = {}
    corpus = defaultdict(list)
    output = args.jsonl.open("w", encoding="utf-8") if args.jsonl else None
    try:
        for entity in sorted(raw):
            playable = portraits.get(entity, {}).get("player_Character")
            if not isinstance(playable, bool):
                playable = entity in official
            status = _entity_status(entity, playable, spawned)["kind"]
            for entity, path, name, value in walk(raw[entity], pointer("/Data", entity), entity):
                treatment, ids = reconcile(path, name, value, by_pointer, assist_roots)
                shape = ("object:" + ",".join(sorted(value)) if isinstance(value, dict)
                         else "array" if isinstance(value, list) else type(value).__name__)
                counts[name] += 1
                entities[name].add(entity)
                shapes[name][shape] += 1
                treatments[treatment] += 1
                row = {"entity": entity, "status": status, "pointer": path, "structure": name,
                       "shape": shape, "valueSha256": digest(value), "treatment": treatment,
                       "operationIds": ids}
                if output:
                    output.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
                if entity in CORPUS and name not in {"safety", "counter", "counter_empower", "safety_empower"}:
                    corpus[entity].append({**row, "value": value})
        proc_bytes = (ROOT / "raw/procs.json").read_bytes()
        proc_counts = Counter()
        proc_rows = []
        for proc_id, proc in sorted(json.loads(proc_bytes)["Data"].items()):
            for _, path, name, value in walk(proc, pointer("/Data", proc_id), proc_id):
                proc_counts[name] += 1
                row = {"effect": proc_id, "pointer": path, "structure": name,
                       "value": value, "valueSha256": digest(value),
                       "treatment": "effect_definition" if proc_id == "AssistNow"
                       else "preserved_reference_or_control"}
                proc_rows.append(row)
                if output:
                    output.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
        proc_inventory = {"sourceSha256": hashlib.sha256(proc_bytes).hexdigest(),
                          "counts": dict(sorted(proc_counts.items())), "entries": proc_rows}
    finally:
        if output:
            output.close()
    report = {"sourceSha256": hashlib.sha256(raw_bytes).hexdigest(),
              "normalizedAvailable": bool(normalized), "effectDefinitions": proc_inventory,
              "structures": {key: {"occurrences": counts[key], "entities": len(entities[key]),
                                    "shapes": dict(sorted(shapes[key].items()))} for key in sorted(counts)},
              "treatments": dict(sorted(treatments.items())),
              "corpus": {key: corpus.get(key, []) for key in CORPUS}}
    data = json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if args.output:
        args.output.write_text(data, encoding="utf-8")
    else:
        print(data, end="")


if __name__ == "__main__":
    main()
