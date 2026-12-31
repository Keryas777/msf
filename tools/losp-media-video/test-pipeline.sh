#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "FFmpeg et ffprobe doivent être installés." >&2
  exit 2
fi

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
source="$work_dir/source-bilingual.mkv"
compressed="$work_dir/optimized.mp4"
hls="$work_dir/hls"

ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "testsrc2=size=1920x1080:rate=25:duration=14" \
  -f lavfi -i "sine=frequency=440:sample_rate=48000:duration=14" \
  -f lavfi -i "sine=frequency=660:sample_rate=48000:duration=14" \
  -map 0:v:0 -map 1:a:0 -map 2:a:0 \
  -metadata:s:a:0 language=eng -metadata:s:a:0 title=English \
  -metadata:s:a:1 language=fra -metadata:s:a:1 title=French \
  -c:v libx264 -preset ultrafast -pix_fmt yuv420p \
  -c:a aac -b:a 64k -shortest "$source"

bash "$script_dir/compress-video.sh" "$source" "$compressed" 23
video_codec="$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of csv=p=0 "$compressed")"
audio_count="$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$compressed" | wc -l | tr -d ' ')"
[[ "$video_codec" == "h264" ]] || { echo "Codec vidéo MP4 inattendu : $video_codec" >&2; exit 1; }
[[ "$audio_count" == "2" ]] || { echo "La compression n’a conservé que $audio_count piste(s) audio." >&2; exit 1; }

bash "$script_dir/transcode-hls.sh" "$source" "$hls"
master="$hls/master.m3u8"
[[ -s "$master" ]] || { echo "Manifeste HLS absent." >&2; exit 1; }
audio_renditions="$(grep -c '^#EXT-X-MEDIA:TYPE=AUDIO' "$master")"
video_variants="$(grep -c '^#EXT-X-STREAM-INF:' "$master")"
[[ "$audio_renditions" == "2" ]] || { echo "Renditions audio HLS trouvées : $audio_renditions." >&2; exit 1; }
[[ "$video_variants" == "3" ]] || { echo "Qualités vidéo trouvées : $video_variants." >&2; exit 1; }
grep -Fq 'LANGUAGE="eng"' "$master" || { echo "Rendition anglaise absente du manifeste." >&2; exit 1; }
grep -Fq 'LANGUAGE="fra"' "$master" || { echo "Rendition française absente du manifeste." >&2; exit 1; }
for resolution in 1920x1080 1280x720 854x480; do
  grep -Fq "RESOLUTION=$resolution" "$master" || { echo "Qualité $resolution absente du manifeste." >&2; exit 1; }
done

python3 - "$master" <<'PY'
import re
import sys
from pathlib import Path

master = Path(sys.argv[1])
lines = master.read_text(encoding="utf-8").splitlines()
variants = []
for index, line in enumerate(lines[:-1]):
    if line.startswith("#EXT-X-STREAM-INF:"):
        variants.append((line, lines[index + 1].strip()))
if len(variants) != 3:
    raise SystemExit("Le manifeste ne référence pas trois playlists vidéo.")
for _, relative in variants:
    playlist = (master.parent / relative).resolve()
    durations = [
        float(match.group(1))
        for line in playlist.read_text(encoding="utf-8").splitlines()
        if (match := re.match(r"#EXTINF:([0-9.]+),", line))
    ]
    if len(durations) < 2:
        raise SystemExit(f"Segments HLS manquants dans {playlist}")
    if any(not 5.7 <= duration <= 6.3 for duration in durations[:-1]):
        raise SystemExit(f"Découpage HLS éloigné de six secondes : {durations}")
PY

echo "Compression MP4 et HLS multi-audio 1080p/720p/480p validés."
