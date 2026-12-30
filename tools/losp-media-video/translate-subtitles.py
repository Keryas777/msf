#!/usr/bin/env python3
"""Translate VTT/SRT cue text offline with an installed Argos Translate model."""

import argparse
import re
import sys
from pathlib import Path


TIMESTAMP = re.compile(r"^\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s+-->")


def main():
    parser = argparse.ArgumentParser(
        description="Traduire localement le texte des sous-titres sans modifier les timecodes."
    )
    parser.add_argument("input", type=Path, help="Fichier source .vtt ou .srt")
    parser.add_argument("from_language", help="Code de langue source, par exemple en")
    parser.add_argument("to_language", help="Code de langue cible, par exemple fr")
    parser.add_argument("output", type=Path, help="Nouveau fichier de sortie .vtt")
    args = parser.parse_args()

    source = args.input.expanduser()
    output = args.output.expanduser()
    if not source.is_file():
        parser.error(f"Fichier source introuvable : {source}")
    if source.resolve() == output.resolve():
        parser.error("Le fichier de sortie doit être distinct de la source.")
    if output.exists():
        parser.error(f"Le fichier de sortie existe déjà : {output}")
    if output.suffix.lower() != ".vtt":
        parser.error("Le fichier de sortie doit porter l’extension .vtt.")

    try:
        from argostranslate import translate
    except ImportError:
        parser.error("Installez d’abord Argos Translate avec : python3 -m pip install argostranslate")

    text = source.read_text(encoding="utf-8-sig").replace("\r\n", "\n").replace("\r", "\n")
    if source.suffix.lower() == ".srt":
        text = re.sub(r"(\d{1,2}:\d{2}:\d{2}),(\d{3})", r"\1.\2", text)
    if not text.lstrip().startswith("WEBVTT"):
        text = "WEBVTT\n\n" + text.lstrip()

    blocks = re.split(r"\n[ \t]*\n", text.strip())
    translated_blocks = []
    translated_cues = 0
    for block in blocks:
        lines = block.split("\n")
        marker = lines[0].strip().upper() if lines else ""
        if marker.startswith(("NOTE", "STYLE", "REGION")):
            translated_blocks.append(block)
            continue
        time_index = next(
            (index for index, line in enumerate(lines) if TIMESTAMP.match(line)),
            None,
        )
        if time_index is None or time_index + 1 >= len(lines):
            translated_blocks.append(block)
            continue

        cue_text = "\n".join(lines[time_index + 1:]).strip()
        if not cue_text:
            translated_blocks.append(block)
            continue
        try:
            translated = translate.translate(
                cue_text, args.from_language.lower(), args.to_language.lower()
            )
        except Exception as error:
            parser.error(
                f"Traduction {args.from_language} → {args.to_language} indisponible "
                f"ou en échec : {error}"
            )
        translated_blocks.append(
            "\n".join(lines[:time_index + 1] + [translated.strip()])
        )
        translated_cues += 1

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n\n".join(translated_blocks).rstrip() + "\n", encoding="utf-8")
    print(f"{translated_cues} sous-titre(s) traduit(s) localement : {output}")
    print("Les timecodes sont conservés. Relisez la traduction avant publication.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
