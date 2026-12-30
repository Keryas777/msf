#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 4 || $# -gt 5 ]]; then
  echo "Usage: bash generate-subtitles.sh input-media whisper-model language output.vtt [audio-track-index]" >&2
  exit 2
fi

input=$1
model=$2
language=$3
output=$4
audio_index=\${5:-0}

if [[ ! -f "$input" || ! -f "$model" ]]; then
  echo "Le média source et le modèle Whisper doivent exister localement." >&2
  exit 2
fi
if [[ ! "$audio_index" =~ ^[0-9]+$ ]]; then
  echo "L’index de piste audio doit être un nombre positif ou nul." >&2
  exit 2
fi
if [[ ! "$output" =~ \.vtt$ ]]; then
  echo "Le fichier de sortie doit porter l’extension .vtt." >&2
  exit 2
fi
if [[ -e "$output" ]]; then
  echo "Le fichier de sous-titres existe déjà : $output" >&2
  exit 2
fi
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v whisper-cli >/dev/null 2>&1; then
  echo "FFmpeg et whisper-cli doivent être installés." >&2
  exit 2
fi

temp_dir="$(mktemp -d)"
trap 'rm -rf "$temp_dir"' EXIT
base="$temp_dir/generated"
ffmpeg -hide_banner -loglevel error -i "$input" -map "0:a:$audio_index" \
  -vn -ac 1 -ar 16000 -c:a pcm_s16le "$temp_dir/audio.wav"
whisper-cli -m "$model" -f "$temp_dir/audio.wav" -l "$language" -ovtt -of "$base"
if [[ ! -s "$base.vtt" ]]; then
  echo "whisper-cli n’a pas produit le fichier VTT attendu." >&2
  exit 1
fi
mv "$base.vtt" "$output"
echo "Sous-titres VTT générés localement : $output"
echo "Relisez les noms, le vocabulaire MSF et les timecodes avant publication."
