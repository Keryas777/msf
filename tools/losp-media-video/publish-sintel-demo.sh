#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
work_root="${RUNNER_TEMP:-/tmp}/losp-sintel-demo"
voice_model="fr_FR-siwis-medium"
root_id="7f1cf154-0c7d-5e91-9b2c-2d5930d95010"
max_media_bytes=3900000000
api_base="https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/r2/buckets/losp-media/objects"

: "${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN is required}"
: "${CLOUDFLARE_ACCOUNT_ID:?CLOUDFLARE_ACCOUNT_ID is required}"

rm -rf "$work_root"
mkdir -p "$work_root"/{source,voices,package}
source_video="$work_root/source/Sintel.2010.1080p.mkv"
source_archive="$work_root/source/Sintel.2010.1080p.mkv.zip"
music_bed="$work_root/source/sintel-m+e-st.flac"
poster="$work_root/source/sintel-poster.jpg"
hls_dir="$work_root/package/hls"
venv="$work_root/venv"
uploaded_keys="$work_root/uploaded-keys.txt"
upload_started=false
publish_complete=false

cleanup() {
  local status=$?
  if [[ "$status" -ne 0 && "$upload_started" == true && "$publish_complete" != true && -f "$uploaded_keys" ]]; then
    echo "::warning::Upload incomplete; removing the objects written by this run."
    while IFS= read -r key; do
      [[ -n "$key" ]] || continue
      curl --silent --show-error --request DELETE "$api_base/$key" \
        --header "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
        --header "cf-r2-jurisdiction: eu" >/dev/null || true
    done < "$uploaded_keys"
  fi
  rm -rf "$work_root"
  exit "$status"
}
trap cleanup EXIT

download() {
  local url="$1" destination="$2"
  echo "Fetching $(basename "$destination")"
  curl --fail --location --retry 4 --retry-delay 2 --silent --show-error "$url" --output "$destination"
}

echo "Downloading Blender Foundation's Sintel source and official supporting assets."
download "https://download.blender.org/demo/movies/Sintel.2010.1080p.mkv.zip" "$source_archive"
download "https://download.blender.org/demo/movies/Sintel.2010.1080p.mkv.md5" "$work_root/source/source.md5"
python3 - "$source_archive" "$source_video" <<'PY'
from pathlib import Path
import sys
import zipfile
archive = zipfile.ZipFile(sys.argv[1])
files = [name for name in archive.namelist() if Path(name).name == "Sintel.2010.1080p.mkv"]
if len(files) != 1:
    raise SystemExit(f"Expected one official Sintel MKV inside the archive, found {len(files)}.")
with archive.open(files[0]) as source, open(sys.argv[2], "wb") as target:
    while True:
        block = source.read(8 * 1024 * 1024)
        if not block:
            break
        target.write(block)
PY
download "https://download.blender.org/durian/movies/sintel-m+e-st.flac" "$music_bed"
download "https://commons.wikimedia.org/wiki/Special:FilePath/Sintel%20poster.jpg" "$poster"

expected_md5="$(awk 'NR==1 {print $1}' "$work_root/source/source.md5")"
actual_md5="$(md5sum "$source_video" | awk '{print $1}')"
[[ -n "$expected_md5" && "$expected_md5" == "$actual_md5" ]] || {
  echo "::error::Downloaded Sintel source failed its official MD5 check."
  exit 1
}
file "$source_video" | grep -qi 'Matroska\|MKV'
file "$poster" | grep -qi 'JPEG image'

python3 - "$source_video" "$work_root/package/sintel.en.vtt" "$work_root/package/sintel.fr.vtt" <<'PY'
import json
from pathlib import Path
import subprocess
import sys

source = sys.argv[1]
result = subprocess.run(
    ["ffprobe", "-v", "error", "-select_streams", "s",
     "-show_entries", "stream=index:stream_tags=language,title", "-of", "json", source],
    capture_output=True, text=True, check=True,
)
streams = json.loads(result.stdout).get("streams", [])
def language_of(stream):
    tags = stream.get("tags", {})
    lang = str(tags.get("language", "")).lower()
    title = str(tags.get("title", "")).lower()
    return lang, title

def find_track(language):
    for stream in streams:
        lang, title = language_of(stream)
        if language == "en" and (lang in {"en", "eng"} or lang.startswith("en-") or "english" in title):
            return stream["index"]
        if language == "fr" and (lang in {"fr", "fre", "fra"} or lang.startswith("fr-") or "french" in title or "français" in title):
            return stream["index"]
    return None

for language, destination in (("en", sys.argv[2]), ("fr", sys.argv[3])):
    index = find_track(language)
    if index is None:
        raise SystemExit(f"The official Sintel MKV does not contain its expected {language} subtitle track.")
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", source,
         "-map", f"0:{index}", "-c:s", "webvtt", "-f", "webvtt", destination],
        check=True,
    )
    text = Path(destination).read_text(encoding="utf-8-sig")
    if not text.lstrip().startswith("WEBVTT") or "-->" not in text:
        raise SystemExit(f"Could not extract usable {language} WebVTT subtitles.")
PY

echo "Installing free offline subtitle and dubbing tools in the hosted runner."
python3 -m venv "$venv"
"$venv/bin/python" -m pip install --disable-pip-version-check --quiet --upgrade pip
"$venv/bin/python" -m pip install --disable-pip-version-check --quiet numpy piper-tts argostranslate
"$venv/bin/python" -m pip install --disable-pip-version-check --quiet --index-url https://download.pytorch.org/whl/cpu "torch==2.5.1+cpu"
"$venv/bin/python" -m piper_tts.download_voices --data-dir "$work_root/voices" "$voice_model"
test -s "$work_root/voices/$voice_model.onnx"
test -s "$work_root/voices/$voice_model.onnx.json"

echo "Generating a French dialogue track over Sintel's official music-and-effects stem."
"$venv/bin/python" "$repo_root/tools/losp-media-video/generate-dub-track.py" \
  "$work_root/package/sintel.fr.vtt" \
  "$work_root/voices/$voice_model.onnx" \
  "$music_bed" \
  "$work_root/package/sintel.fr.m4a"
test -s "$work_root/package/sintel.fr.m4a"

echo "Exercising local subtitle translation with the official English captions."
"$venv/bin/argospm" update
"$venv/bin/argospm" install translate-en_fr
"$venv/bin/python" "$repo_root/tools/losp-media-video/translate-subtitles.py" \
  "$work_root/package/sintel.en.vtt" en fr "$work_root/package/translation-check.fr.vtt"
grep -q '^WEBVTT' "$work_root/package/translation-check.fr.vtt"
grep -q -- '-->' "$work_root/package/translation-check.fr.vtt"

echo "Building whisper.cpp and transcribing the original English dialogue on the cloud runner."
git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp.git "$work_root/whisper.cpp"
cmake -S "$work_root/whisper.cpp" -B "$work_root/whisper.cpp/build" \
  -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DGGML_NATIVE=OFF
cmake --build "$work_root/whisper.cpp/build" --config Release --parallel 2
export PATH="$work_root/whisper.cpp/build/bin:$PATH"
download "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin?download=true" "$work_root/source/ggml-base.en.bin"
bash "$repo_root/tools/losp-media-video/generate-subtitles.sh" \
  "$source_video" "$work_root/source/ggml-base.en.bin" en "$work_root/package/transcription-check.en.vtt" 0
grep -q '^WEBVTT' "$work_root/package/transcription-check.en.vtt"
grep -q -- '-->' "$work_root/package/transcription-check.en.vtt"

echo "Muxing two genuinely separate audio tracks before adaptive encoding."
ffmpeg -hide_banner -loglevel error -y \
  -i "$source_video" -i "$work_root/package/sintel.fr.m4a" \
  -map 0:v:0 -map 0:a:0 -map 1:a:0 -map_metadata 0 \
  -c:v copy -c:a copy -shortest \
  -metadata:s:a:0 language=eng -metadata:s:a:0 title="English (original)" \
  -metadata:s:a:1 language=fra -metadata:s:a:1 title="Français (doublage Piper)" \
  -disposition:a:0 default -disposition:a:1 0 \
  "$work_root/package/Sintel-bilingual.mkv"
audio_count="$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$work_root/package/Sintel-bilingual.mkv" | wc -l)"
[[ "$audio_count" -eq 2 ]] || { echo "::error::Expected two separate audio tracks, found $audio_count."; exit 1; }

python3 "$repo_root/tools/losp-media-video/transcode-hls.py" "$work_root/package/Sintel-bilingual.mkv" "$hls_dir"
master="$hls_dir/master.m3u8"
test -s "$master"
[[ "$(grep -c '^#EXT-X-MEDIA:TYPE=AUDIO' "$master")" -ge 2 ]]
grep -q 'LANGUAGE="eng"' "$master"
grep -q 'LANGUAGE="fra"' "$master"
grep -q '818p' "$master"
grep -q '720p' "$master"
grep -q '480p' "$master"

echo "Preparing private catalogue records and checking the complete R2 storage cap."
python3 - "$work_root" "$root_id" "$voice_model" <<'PY'
from datetime import datetime, timezone
from pathlib import Path
import json
import mimetypes
import os
import sys
import uuid

work = Path(sys.argv[1])
root_id = sys.argv[2]
voice_model = sys.argv[3]
package = work / "package"
hls = package / "hls"
master = hls / "master.m3u8"
root_uuid = uuid.UUID(root_id)
storage_provider = "r2-eu"
visibility = "admins"
now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
duration = int(float(os.environ.get("VIDEO_DURATION", "1")))
description = (
    "Film de démonstration LoSP Video, version intégrale de Sintel (2010). "
    "Pistes audio distinctes : anglais original et doublage français de démonstration généré hors ligne par Piper "
    f"({voice_model}) sur la piste officielle musique/effets sans dialogues. "
    "Sous-titres officiels anglais et français. "
    "Œuvre du Blender Foundation / Durian Open Movie, licence CC BY 3.0 : "
    "https://creativecommons.org/licenses/by/3.0/ — https://durian.blender.org/sharing/ . "
    "Le générique intégral est conservé. Le doublage est synthétique et non officiel; Blender Foundation ne sponsorise pas LoSP. "
    "Voix Piper SIWIS sous CC BY 4.0; crédit du corpus SIWIS et du modèle Hi-Fi TTS : "
    "https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/siwis/medium ."
)

def child_id(name):
    return str(uuid.uuid5(root_uuid, "losp-sintel-demo:" + name))

def content_type(path):
    suffix = Path(path).suffix.lower()
    return {
        ".m3u8": "application/vnd.apple.mpegurl",
        ".ts": "video/mp2t",
        ".vtt": "text/vtt; charset=utf-8",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
    }.get(suffix, mimetypes.guess_type(str(path))[0] or "application/octet-stream")

upload_rows = []
stream_assets = []
records = []
for local in sorted(path for path in hls.rglob("*") if path.is_file() and path != master):
    relative = local.relative_to(hls).as_posix()
    asset_id = child_id("stream:" + relative)
    key = f"media/{asset_id}/original"
    record = {
        "id": asset_id, "key": key, "storageProvider": storage_provider,
        "kind": "stream-segment", "parentId": root_id, "streamPath": relative,
        "filename": relative, "title": relative, "contentType": content_type(local),
        "size": local.stat().st_size, "visibility": visibility, "language": "und",
        "createdAt": now, "updatedAt": now,
    }
    records.append(record)
    stream_assets.append({"id": asset_id, "path": relative})
    record_file = work / "package" / "records" / f"{asset_id}.json"
    record_file.parent.mkdir(parents=True, exist_ok=True)
    record_file.write_text(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    upload_rows.append((key, str(local)))

subtitle_specs = [
    ("subtitle:en", package / "sintel.en.vtt", "English subtitles", "eng"),
    ("subtitle:fr", package / "sintel.fr.vtt", "Sous-titres français", "fra"),
]
subtitles = []
for stable_name, local, label, language in subtitle_specs:
    asset_id = child_id(stable_name)
    key = f"media/{asset_id}/original"
    record = {
        "id": asset_id, "key": key, "storageProvider": storage_provider,
        "kind": "subtitle", "parentId": root_id, "filename": f"sintel-{language}.vtt",
        "title": label, "contentType": "text/vtt; charset=utf-8", "size": local.stat().st_size,
        "language": language, "format": "vtt", "visibility": visibility,
        "createdAt": now, "updatedAt": now,
    }
    records.append(record)
    subtitles.append({"id": asset_id, "label": label, "language": language, "format": "vtt"})
    record_file = work / "package" / "records" / f"{asset_id}.json"
    record_file.write_text(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    upload_rows.append((key, str(local)))

poster_local = work / "source" / "sintel-poster.jpg"
poster_id = child_id("poster")
poster_key = f"media/{poster_id}/original"
poster_record = {
    "id": poster_id, "key": poster_key, "storageProvider": storage_provider,
    "kind": "thumbnail", "parentId": root_id, "filename": "sintel-poster.jpg",
    "title": "Affiche officielle Sintel", "contentType": "image/jpeg",
    "size": poster_local.stat().st_size, "language": "und", "visibility": visibility,
    "createdAt": now, "updatedAt": now,
}
records.append(poster_record)
record_file = work / "package" / "records" / f"{poster_id}.json"
record_file.write_text(json.dumps(poster_record, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
upload_rows.append((poster_key, str(poster_local)))

root_record = {
    "id": root_id, "key": f"media/{root_id}/original", "storageProvider": storage_provider,
    "kind": "video", "title": "Sintel — démonstration LoSP Video",
    "description": description, "filename": "Sintel-bilingual-master.m3u8",
    "contentType": "application/vnd.apple.mpegurl", "size": master.stat().st_size,
    "language": "eng", "collection": "Démo LoSP Video", "category": "Animation",
    "publicationDate": "2010-09-27", "duration": duration,
    "chapters": [], "streamPath": "master.m3u8", "streamAssets": stream_assets,
    "audioTracks": [], "subtitles": subtitles, "thumbnailId": poster_id,
    "visibility": visibility, "archived": False, "createdAt": now, "updatedAt": now,
}
root_file = work / "package" / "records" / f"{root_id}.json"
root_file.write_text(json.dumps(root_record, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
upload_rows.append((root_record["key"], str(master)))
for record in records:
    record_prefix = 'stream-assets' if record['kind'] == 'stream-segment' else 'catalog'
    upload_rows.append((f"{record_prefix}/{record['id']}.json", str(work / 'package' / 'records' / f"{record['id']}.json")))
upload_rows.append((f"catalog/{root_id}.json", str(root_file)))

total = sum(Path(file_name).stat().st_size for _, file_name in upload_rows if not _.startswith("catalog/"))
(work / "package" / "upload.tsv").write_text(
    "".join(f"{key}\t{file_name}\n" for key, file_name in upload_rows), encoding="utf-8"
)
(work / "package" / "payload-size.txt").write_text(str(total), encoding="ascii")
(work / "package" / "uploaded-keys.txt").write_text(
    "".join(key + "\n" for key, _ in upload_rows), encoding="utf-8"
)
print(f"Prepared {len(stream_assets)} stream assets, two subtitle tracks and one 2:3 poster.")
print(f"R2 media payload: {total / 1_000_000:.1f} MB; visibility: {visibility}.")
PY

export VIDEO_DURATION
VIDEO_DURATION="$(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$source_video")"
# Regenerate records now that the source duration has been measured.
python3 - "$work_root" "$root_id" "$voice_model" <<'PY'
from pathlib import Path
import json
import sys
work = Path(sys.argv[1])
root = work / "package" / "records" / f"{sys.argv[2]}.json"
record = json.loads(root.read_text(encoding="utf-8"))
record["duration"] = int(float(__import__("os").environ["VIDEO_DURATION"]))
root.write_text(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
PY

payload_bytes="$(cat "$work_root/package/payload-size.txt")"
(( payload_bytes < 3500000000 )) || { echo "::error::Demo payload exceeds the 3.5 GB safety ceiling."; exit 1; }

remote_bytes=0
cursor=""
while :; do
  page="$work_root/r2-list.json"
  query="per_page=1000"
  [[ -z "$cursor" ]] || query="$query&cursor=$cursor"
  curl --fail --silent --show-error --get "$api_base" \
    --header "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
    --header "cf-r2-jurisdiction: eu" --data "$query" --output "$page"
  read -r page_bytes cursor < <(python3 - "$page" <<'PY'
import json
import sys
data = json.loads(open(sys.argv[1], encoding="utf-8").read())
if not data.get("success"):
    raise SystemExit("Cloudflare R2 listing failed.")
total = sum(int(item.get("size", 0)) for item in data.get("result", []))
cursor = data.get("result_info", {}).get("cursor") or ""
print(total, cursor)
PY
)
  remote_bytes=$((remote_bytes + page_bytes))
  [[ -z "$cursor" ]] && break
done
(( remote_bytes + payload_bytes < max_media_bytes )) || {
  echo "::error::R2 contents plus demo exceed the existing LoSP Media 3.9 GB cap; nothing was uploaded."
  exit 1
}
echo "R2 preflight: current $((remote_bytes / 1000000)) MB + demo $((payload_bytes / 1000000)) MB remains below $((max_media_bytes / 1000000)) MB."

npm install --silent --no-audit --no-fund --prefix "$work_root/wrangler" wrangler@4.34.0
wrangler="$work_root/wrangler/node_modules/.bin/wrangler"
cd "$repo_root/workers/losp-media"
: > "$uploaded_keys"

echo "Uploading verified media to the existing private LoSP R2 bucket."
upload_started=true
while IFS=$'\t' read -r key file_path; do
  "$wrangler" r2 object put "losp-media/$key" --file="$file_path" --remote --jurisdiction eu >/dev/null
  printf '%s\n' "$key" >> "$uploaded_keys"
done < "$work_root/package/upload.tsv"

echo "Sintel bilingual HLS, poster, subtitles and private catalogue records are ready."
{
  echo "## LoSP Video — Sintel cloud pipeline"
  echo ""
  echo "- Source integrity: official Blender MD5 passed."
  echo "- Cloud processing: Piper French dub, Argos subtitle translation check, Whisper.cpp English transcription, FFmpeg HLS."
  echo "- Actual HLS: native 818p (1920×818 source; no upscale), 720p, 480p; separate English and French audio renditions; official English/French subtitle files."
  echo "- Catalogue visibility: administrators only; full film credits retained."
  echo "- R2 preflight: $((remote_bytes / 1000000)) MB existing + $((payload_bytes / 1000000)) MB demo, below the 3.9 GB application cap."
} >> "$GITHUB_STEP_SUMMARY"
publish_complete=true
