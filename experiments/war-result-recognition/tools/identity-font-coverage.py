#!/usr/bin/env python3
"""Audit scalar coverage in private Unity Font assets and extracted SDF packs."""
import argparse
import hashlib
import io
import json
from pathlib import Path

from fontTools.ttLib import TTFont, TTLibError
import UnityPy


def codepoint(character):
    return f"U+{ord(character):04X}"


def audit(source, packs, diagnosis):
    characters = sorted({scalar for row in diagnosis["rows"]
                         for scalar in (row["nativeScalarsAbsent"] or [])})
    atlas_scalars = {reference["text"] for pack in packs for reference in pack["references"]}
    sources = []
    for asset in UnityPy.load(str(source)).objects:
        if asset.type.name != "Font":
            continue
        font = asset.read()
        entry = {"assetsFile": asset.assets_file.name, "name": font.m_Name,
                 "pathId": asset.path_id, "covered": [], "status": "embedded"}
        try:
            with TTFont(io.BytesIO(bytes(font.m_FontData)), fontNumber=0) as table:
                cmap = table.getBestCmap() or {}
                entry["covered"] = [codepoint(c) for c in characters
                                    if cmap.get(ord(c)) not in (None, ".notdef")]
        except TTLibError:
            entry["status"] = "unreadable-font"
        sources.append(entry)
    return {"schemaVersion": 1, "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "scope": "Private cmap inventory. Glyph presence does not establish in-game rendering.",
            "unknownSymbolRows": sum(not row["literalReference"] for row in diagnosis["rows"]),
            "atlasScalars": [codepoint(c) for c in characters if c in atlas_scalars],
            "testedScalars": [codepoint(c) for c in characters], "fonts": sources}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for argument in ("unity-data", "native-packs", "diagnosis", "output"):
        parser.add_argument("--"+argument, type=Path, required=True)
    args = parser.parse_args()
    report = audit(args.unity_data, json.loads(args.native_packs.read_bytes()),
                   json.loads(args.diagnosis.read_bytes()))
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False, indent=2)
        file.write("\n")


if __name__ == "__main__":
    main()
