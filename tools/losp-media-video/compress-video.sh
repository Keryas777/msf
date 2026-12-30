#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: bash compress-video.sh input-video output.mp4 [crf-18-to-30]" >&2
  exit 2
fi

input=$1
output=$2
quality=${3:-23}

if [[ ! -f "$input" ]]; then
  echo "Fichier source introuvable : $input" >&2
  exit 2
fi
if [[ ! "$output" =~ \.mp4$ ]]; then
  echo "Le fichier de sortie doit porter l’extension .mp4." >&2
  exit 2
fi
if [[ -e "$output" ]]; then
  echo "Le fichier de sortie existe déjà : $output" >&2
  echo "Choisissez un autre nom pour conserver l’original." >&2
  exit 2
fi
if [[ ! "$quality" =~ ^(1[8-9]|2[0-9]|30)$ ]]; then
  echo "Le CRF doit être un nombre de 18 à 30 (23 par défaut)." >&2
  exit 2
fi
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "FFmpeg et ffprobe doivent être installés." >&2
  exit 2
fi
if [[ -z "$(ffprobe -v error -select_streams v:0 -show_entries stream=index -of csv=p=0 "$input")" ]]; then
  echo "La source ne contient pas de piste vidéo." >&2
  exit 2
fi

ffmpeg -hide_banner -i "$input" \
  -map 0:v:0 -map '0:a?' -map_metadata 0 -map_chapters 0 \
  -vf "scale=w=1920:h=1920:force_original_aspect_ratio=decrease:force_divisible_by=2" \
  -c:v libx264 -preset slow -crf "$quality" -profile:v main -pix_fmt yuv420p \
  -c:a aac -ac 2 -ar 48000 -b:a 128k \
  -movflags +faststart "$output"

echo "MP4 optimisé : $output"
echo "Comparez taille, image, synchronisation et toutes les pistes audio avant publication."
