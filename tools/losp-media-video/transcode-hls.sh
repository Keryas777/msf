#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: bash transcode-hls.sh input-video output-folder" >&2
  exit 2
fi

input=$1
output=$2

if [[ ! -f "$input" ]]; then
  echo "Fichier source introuvable : $input" >&2
  exit 2
fi
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "FFmpeg et ffprobe doivent être installés." >&2
  exit 2
fi
if [[ -z "$(ffprobe -v error -select_streams a:0 -show_entries stream=index -of csv=p=0 "$input")" ]]; then
  echo "Cette variante attend une source avec au moins une piste audio." >&2
  exit 2
fi
if [[ -e "$output" ]]; then
  echo "Le dossier de sortie existe déjà : $output" >&2
  echo "Choisissez un nouveau dossier pour éviter de mélanger des segments." >&2
  exit 2
fi

mkdir -p "$output"
ffmpeg -hide_banner -i "$input" \
  -filter_complex "[0:v]split=2[v720][v480];[v720]scale=w=1280:h=720:force_original_aspect_ratio=decrease:force_divisible_by=2[v720out];[v480]scale=w=854:h=480:force_original_aspect_ratio=decrease:force_divisible_by=2[v480out]" \
  -map "[v720out]" -map 0:a:0 -map "[v480out]" -map 0:a:0 \
  -c:v libx264 -preset medium -profile:v main -pix_fmt yuv420p -sc_threshold 0 \
  -g 180 -keyint_min 180 -force_key_frames "expr:gte(t,n_forced*6)" \
  -b:v:0 2800k -maxrate:v:0 3000k -bufsize:v:0 5600k \
  -b:v:1 1300k -maxrate:v:1 1450k -bufsize:v:1 2600k \
  -c:a aac -ac 2 -ar 48000 -b:a:0 128k -b:a:1 96k \
  -f hls -hls_time 6 -hls_playlist_type vod \
  -hls_segment_filename "$output/variant_%v/segment_%05d.ts" \
  -master_pl_name master.m3u8 \
  -var_stream_map "v:0,a:0 v:1,a:1" \
  "$output/variant_%v/index.m3u8"

echo "Flux HLS créé dans : $output"
echo "Dans Administration LoSP Media, importez le dossier $output."
