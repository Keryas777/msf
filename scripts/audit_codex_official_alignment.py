"""Compare controlled mechanic mentions with technical projections, without upgrading evidence."""
import argparse
import collections
import json
import re
import unicodedata
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    manifest = json.loads((args.candidate / "manifest.json").read_text())
    root = args.candidate / manifest["currentPath"]
    catalog = json.loads((root / "mechanics.json").read_text())
    labels = {m["id"]: m["label"] for section in ("primary", "technical")
              for m in catalog.get(section, []) if m.get("label")}
    def normalized(text):
        return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if not unicodedata.combining(c))
    counts = collections.Counter()
    examples = []
    for path in sorted((root / "characters").glob("*.json")):
        character = json.loads(path.read_text())
        for ability in character.get("abilities", []):
            technical = {m for op in ability.get("operations", []) for m in op.get("mechanicIds", [])}
            technical.update(m for op in ability.get("associatedTechnicalOperations", []) for m in op.get("mechanicIds", []))
            text = normalized(ability.get("officialText") or "")
            textual = {m["mechanicId"] for m in ability.get("mentions", []) if m.get("mechanicId")}
            textual.update(key for key in technical if key in labels and len(labels[key]) >= 4
                           and re.search(r"(?<!\w)" + re.escape(normalized(labels[key])) + r"(?!\w)", text))
            groups = {"cooccurrence": technical & textual, "text_only": textual - technical,
                      "technical_only": technical - textual}
            for category, ids in groups.items():
                counts[category] += len(ids)
            counts["abilities"] += 1
            if character["character"]["id"] in ("Echo", "Destroyer"):
                examples.append({"character": character["character"]["id"], "ability": ability["id"],
                                 "name": ability.get("name"), **{k: sorted(v) for k, v in groups.items()}})
    report = {"generation": manifest["currentPayloadSetChecksum"],
              "method": "Libellés contrôlés et mentions existantes par capacité. La cooccurrence ne prouve pas l’équivalence des conditions, des valeurs ou des déclencheurs. Les écarts nécessitent une qualification humaine.",
              "counts": dict(counts), "referenceCases": examples}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(dict(counts)))


if __name__ == "__main__":
    main()
