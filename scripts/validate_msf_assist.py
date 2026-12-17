"""Verify assist projections against the normalized source and candidate."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path

from scripts.audit_msf_assist import CORPUS


def read(path):
    return json.loads(path.read_bytes())


def validate(normalized_path, explorer):
    normalized = read(normalized_path)
    stable = read(explorer / "manifest.json")
    generation = explorer / stable["currentPath"]
    manifest = read(generation / "generation-manifest.json")
    assert hashlib.sha256((generation / "generation-manifest.json").read_bytes()).hexdigest() == stable["generationManifest"]["sha256"]
    for item in manifest["payloads"]:
        payload = (generation / item["path"]).read_bytes()
        assert len(payload) == item["sizeBytes"], item["path"]
        assert hashlib.sha256(payload).hexdigest() == item["sha256"], item["path"]
    operations = normalized["operations"]
    assist = [op for op in operations if op.get("mechanicFamily") == "assist"]
    ready = [op for op in operations if op["kind"] == "effect_apply"
             and (op.get("effect") or {}).get("effectId") == "AssistNow"]
    expected = {op["id"] for op in assist + ready}
    shard = read(generation / "mechanics/action-assist.json")
    found = set()
    facets = {}
    echo = []
    for facet in shard["facets"]:
        records = [record for page in facet["pages"] for record in
                   read(generation / page["path"])["records"]]
        assert sum(r["occurrenceCount"] for r in records) == facet["occurrenceCount"]
        ids = [op["id"] for record in records for op in record["occurrences"]]
        assert len(ids) == len(set(ids)) == facet["occurrenceCount"]
        found.update(ids)
        facets[facet["id"]] = {"occurrences": len(ids), "abilities": facet["abilityCount"],
                               "characters": facet["characterCount"]}
        if facet["id"] == "assist_decrease":
            echo = [r for r in records if r["characterId"] == "Echo"]
    assert found == expected, (len(found - expected), len(expected - found))
    assert len(echo) == 1 and echo[0]["abilityType"] == "passive"
    echo_stats = [op for op in assist if op["characterId"] == "Echo" and op["assist"]["type"] == "decrease"]
    assert {op["assist"]["context"] for op in echo_stats} == {"attack", "nonattack"}
    for op in echo_stats:
        assert op["metrics"]["delta"]["values"] == [0, -50, -50, -100, -100]
        assert "AccuracyDown" in json.dumps(op["conditions"])
    assert "assist-now" in {r["id"] for r in shard["relatedMechanics"]}
    assert "action-assist" in {r["id"] for r in read(generation / "mechanics/assist-now.json")["relatedMechanics"]}
    corpus = defaultdict(list)
    for op in assist:
        if op["characterId"] in CORPUS:
            corpus[op["characterId"]].append({
                "id": op["id"], "type": op["assist"]["type"],
                "context": op["assist"].get("context"), "source": op["source"]["valuePointer"],
                "metrics": op["metrics"], "entry": op["assist"].get("sourceEntry"),
            })
    return {"generation": stable["currentPayloadSetChecksum"],
            "payloadFilesVerified": len(manifest["payloads"]),
            "facets": facets, "occurrences": len(found),
            "operationKinds": dict(sorted(Counter(op["kind"] for op in assist).items())),
            "readyApplications": len(ready), "corpus": dict(sorted(corpus.items())),
            "echo": {"abilityId": echo[0]["abilityId"], "name": echo[0]["abilityName"],
                     "occurrences": echo[0]["occurrenceCount"]}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--normalized", type=Path, required=True)
    parser.add_argument("--explorer", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.write_text(json.dumps(validate(args.normalized, args.explorer), ensure_ascii=False,
                                     indent=2, sort_keys=True) + "\n")
