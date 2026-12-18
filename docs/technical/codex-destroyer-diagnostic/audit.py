"""Read-only audit. Usage: python audit.py REPO EXPLORER_ZIP OUTPUT_DIR"""
import csv
import json
import sys
import zipfile
from pathlib import Path

repo, archive, out = map(Path, sys.argv[1:])
def load(path):
    return json.loads((repo / path).read_text(encoding="utf-8"))
raw = load("data/msf-capabilities/raw/characters.json")["Data"]
portraits = {v["id"]: v for v in load("docs/data/msf-characters.json")}
presentations = {v["id"]: v for v in load("data/msf-capabilities/raw/msf-character-abilities-fr.json")}
out.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(archive) as z:
    names = z.namelist()
    catalogs = [n for n in names if n.endswith("/characters.json")]
    if len(catalogs) != 1:
        raise ValueError("Expected one generation catalog")
    prefix = catalogs[0].removesuffix("/characters.json")
    def read(name):
        return json.loads(z.read(name))
    catalog = {v["id"] for v in read(catalogs[0])["records"]}
    shards = {}
    for name in names:
        if name.startswith(prefix + "/characters/") and name.endswith(".json"):
            shard = read(name)["character"]
            if shard["id"] in shards:
                raise ValueError("Duplicate shard: " + shard["id"])
            shards[shard["id"]] = shard
    rows = []
    for key in sorted(set(raw) | set(portraits) | set(presentations) | set(shards) | catalog):
        p = portraits.get(key, {})
        s = shards.get(key, {})
        status = (s.get("status") or {}).get("kind", "")
        rows.append(dict(id=key, name=p.get("nameKey", ""), raw=key in raw,
            portrait_playable=p.get("player_Character", ""), presentation=key in presentations,
            catalog=key in catalog, shard=key in shards, playable=s.get("playable", ""),
            official=s.get("official", ""), status=status,
            dd_eligible=bool(s.get("playable") is True and (s.get("official") is True or status == "official"))))
    with (out / "classification.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    def ids(test):
        return [r["id"] for r in rows if test(r)]
    summary = dict(generation=prefix, raw=len(raw), portraits=len(portraits),
        presentations=len(presentations), shards=len(shards), catalog=len(catalog),
        portrait_playable=ids(lambda r:r["portrait_playable"] is True),
        portrait_playable_without_raw=ids(lambda r:r["portrait_playable"] is True and not r["raw"]),
        playable_shards=ids(lambda r:r["playable"] is True),
        eligible_without_catalog=ids(lambda r:r["dd_eligible"] and not r["catalog"]),
        playable_without_presentation=ids(lambda r:r["portrait_playable"] is True and not r["presentation"]),
        catalog_without_playable_portrait=ids(lambda r:r["catalog"] and r["portrait_playable"] is not True))
    (out / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
