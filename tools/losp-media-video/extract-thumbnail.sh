#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: bash extract-thumbnail.sh input-video output.jpg [seconds]" >&2
  exit 2
fi
input=$1
output=$2
timestamp=\${3:-0}

if [[ ! -f "$input" ]]; then
  echo "Fichier source introuvable : $input" >&2
  exit 2
fi
if [[ ! "$output" =~ \.(jpg|jpeg)$ ]]; then
  echo "Le fichier de sortie doit porter l’extension .jpg ou .jpeg." >&2
  exit 2
fi
if [[ -e "$output" ]]; then
  echo "Le fichier de sortie existe déjà : $output" >&2
  exit 2
fi
if [[ ! "$timestamp" =~ ^[0-9]+([.][0-9]+)?$ ]]; then
  echo "La position doit être exprimée en secondes, par exemple 42.5." >&2
  exit 2
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "FFmpeg doit être installé." >&2
  exit 2
fi

ffmpeg -hide_banner -loglevel error -ss "$timestamp" -i "$input" -frames:v 1 \
  -vf "scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2" \
  -q:v 3 "$output"
echo "Affiche extraite localement : $output"
