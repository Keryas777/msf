#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
video_id="$1"
source_language="$2"
target_language="$3"
include_dub="$4"
run_id="$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
work_root="$RUNNER_TEMP/losp-video-$video_id-$run_id"
api_base="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets/losp-media/objects"
max_media_bytes=3900000000

[[ -n "$CLOUDFLARE_API_TOKEN" && -n "$CLOUDFLARE_ACCOUNT_ID" ]] || { echo "::error::Cloudflare credentials are required."; exit 2; }
[[ "$video_id" =~ ^[a-fA-F0-9-]{36}$ ]] || { echo "::error::video_id must be a UUID."; exit 2; }
[[ "$source_language" == en || "$source_language" == fr ]] || { echo "::error::Source language must be en or fr."; exit 2; }
[[ "$target_language" == en || "$target_language" == fr ]] || { echo "::error::Target language must be en or fr."; exit 2; }
[[ "$source_language" != "$target_language" ]] || { echo "::error::Choose the other language for the translated subtitle and dub."; exit 2; }
[[ "$include_dub" == true || "$include_dub" == false ]] || { echo "::error::include_dub must be true or false."; exit 2; }

mkdir -p "$work_root/source" "$work_root/package" "$work_root/voices"
catalog_file="$work_root/source/catalog.json"
source_key_file="$work_root/source/source-key.txt"
source_filename_file="$work_root/source/source-filename.txt"
venv="$work_root/venv"
uploaded_keys="$work_root/uploaded-keys.txt"
upload_started=false
publish_complete=false

cleanup() {
  local status=$?
  if [[ "$status" -ne 0 && "$upload_started" == true && "$publish_complete" != true && -f "$uploaded_keys" ]]; then
    echo "::warning::Processing did not publish; removing only objects created by this run."
    while IFS= read -r key; do
      [[ -n "$key" ]] || continue
      curl --silent --show-error --request DELETE "$api_base/$key" \
        --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
        --header "cf-r2-jurisdiction: eu" >/dev/null || true
    done < "$uploaded_keys"
  fi
  rm -rf "$work_root"
  exit "$status"
}
trap cleanup EXIT

echo "Installing Wrangler on the disposable hosted runner."
npm install --silent --no-audit --no-fund --prefix "$work_root/wrangler" wrangler@4.34.0
wrangler="$work_root/wrangler/node_modules/.bin/wrangler"
cd "$repo_root/workers/losp-media"
"$wrangler" r2 object get "losp-media/catalog/$video_id.json" --file="$catalog_file" --remote --jurisdiction eu

python3 - "$catalog_file" "$video_id" "$source_key_file" "$source_filename_file" <<'PY'
import json
from pathlib import Path
import re
import sys

catalog_path, requested_id, key_path, filename_path = map(Path, sys.argv[1:])
record = json.loads(catalog_path.read_text(encoding="utf-8"))
if record.get("id") != requested_id or record.get("kind") != "video":
    raise SystemExit("The selected catalogue record is not a video.")
if record.get("visibility") != "admins":
    raise SystemExit("Only an administrator-only draft can be processed.")
if record.get("streamPath") or record.get("streamAssets"):
    raise SystemExit("This draft already has an adaptive stream; upload a fresh private source draft to process it again.")
if (record.get("storageProvider") or "r2-eu") != "r2-eu":
    raise SystemExit("Cloud processing currently supports only the qualified private R2 provider.")
filename = str(record.get("filename") or "")
if Path(filename).suffix.lower() not in {".mp4", ".m4v", ".mkv", ".mov", ".webm"}:
    raise SystemExit("Upload an MP4, M4V, MKV, MOV or WebM source first.")
key = str(record.get("sourceKey") or record.get("key") or "")
if not re.fullmatch(r"media/[a-f0-9-]{36}/[A-Za-z0-9._/-]+", key, re.I) or ".." in key.split("/"):
    raise SystemExit("The source object key is not a permitted LoSP media key.")
if Path(key).parts[1].lower() != requested_id.lower():
    raise SystemExit("The source object does not belong to this video.")
key_path.write_text(key, encoding="utf-8")
filename_path.write_text(filename, encoding="utf-8")
PY

source_key="$(cat "$source_key_file")"
source_filename="$(cat "$source_filename_file")"
source_extension="$(basename "$source_filename" | sed 's/.*\.//')"
source_extension="$(printf '%s' "$source_extension" | tr '[:upper:]' '[:lower:]')"
source_video="$work_root/source/original.$source_extension"
"$wrangler" r2 object get "losp-media/$source_key" --file="$source_video" --remote --jurisdiction eu
source_bytes="$(stat -c '%s' "$source_video")"
(( source_bytes > 0 && source_bytes < max_media_bytes )) || { echo "::error::Source size is empty or above the existing 3.9 GB application cap."; exit 1; }
file "$source_video"

echo "Preparing subtitle, translation and optional dubbing tools on the hosted runner."
python3 -m venv "$venv"
"$venv/bin/python" -m pip install --disable-pip-version-check --quiet --upgrade pip
"$venv/bin/python" -m pip install --disable-pip-version-check --quiet numpy piper-tts argostranslate
"$venv/bin/python" -m pip install --disable-pip-version-check --quiet --index-url https://download.pytorch.org/whl/cpu "torch==2.5.1+cpu"
if [[ "$include_dub" == true ]]; then
  "$venv/bin/python" -m pip install --disable-pip-version-check --quiet demucs==4.0.1
fi

if [[ "$source_language" == en ]]; then
  whisper_model="ggml-base.en.bin"
  voice_model="fr_FR-siwis-medium"
  translation_model="translate-en_fr"
  target_code="fra"
  target_label="Français"
else
  whisper_model="ggml-base.bin"
  voice_model="en_US-lessac-medium"
  translation_model="translate-fr_en"
  target_code="eng"
  target_label="English"
fi

git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp.git "$work_root/whisper.cpp"
cmake -S "$work_root/whisper.cpp" -B "$work_root/whisper.cpp/build" \
  -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DGGML_NATIVE=OFF
cmake --build "$work_root/whisper.cpp/build" --config Release --parallel 2
export PATH="$work_root/whisper.cpp/build/bin:$PATH"
model_path="$work_root/source/$whisper_model"
curl --fail --location --retry 4 --retry-delay 2 --silent --show-error \
  "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$whisper_model?download=true" --output "$model_path"

ffprobe -v error -select_streams a:0 -show_entries stream=index -of csv=p=0 "$source_video" | grep -q .
bash "$repo_root/tools/losp-media-video/generate-subtitles.sh" \
  "$source_video" "$model_path" "$source_language" "$work_root/package/source.vtt" 0
grep -q '^WEBVTT' "$work_root/package/source.vtt"
grep -q -- '-->' "$work_root/package/source.vtt"

"$venv/bin/argospm" update
"$venv/bin/argospm" install "$translation_model"
"$venv/bin/python" "$repo_root/tools/losp-media-video/translate-subtitles.py" \
  "$work_root/package/source.vtt" "$source_language" "$target_language" "$work_root/package/translated.vtt"
grep -q '^WEBVTT' "$work_root/package/translated.vtt"
grep -q -- '-->' "$work_root/package/translated.vtt"

transcode_source="$source_video"
if [[ "$include_dub" == true ]]; then
  echo "Separating the original dialogue from its accompaniment with free Demucs CPU inference."
  ffmpeg -hide_banner -loglevel error -y -i "$source_video" -map 0:a:0 -vn -ac 2 -ar 44100 \
    "$work_root/source/dialogue-mix.wav"
  "$venv/bin/python" -m demucs --two-stems=vocals -n htdemucs --device cpu \
    -o "$work_root/source/stems" "$work_root/source/dialogue-mix.wav"
  bed="$work_root/source/stems/htdemucs/dialogue-mix/no_vocals.wav"
  test -s "$bed"
  "$venv/bin/python" -m piper_tts.download_voices --data-dir "$work_root/voices" "$voice_model"
  test -s "$work_root/voices/$voice_model.onnx"
  "$venv/bin/python" "$repo_root/tools/losp-media-video/generate-dub-track.py" \
    "$work_root/package/translated.vtt" "$work_root/voices/$voice_model.onnx" \
    "$bed" "$work_root/package/dub.m4a"
  test -s "$work_root/package/dub.m4a"
  original_audio_count="$(ffprobe -v error -select_streams a -show_entries stream=index \
    -of csv=p=0 "$source_video" | wc -l)"
  (( original_audio_count > 0 && original_audio_count < 10 )) || {
    echo "::error::Dubbed HLS supports at most nine source tracks plus the generated track."
    exit 1
  }
  ffmpeg -hide_banner -loglevel error -y \
    -i "$source_video" -i "$work_root/package/dub.m4a" \
    -map 0:v:0 -map 0:a? -map 1:a:0 -map_metadata 0 \
    -c:v copy -c:a copy \
    -metadata:s:a:"$original_audio_count" language="$target_code" \
    -metadata:s:a:"$original_audio_count" title="$target_label (doublage LoSP)" \
    -disposition:a:"$original_audio_count" 0 \
    "$work_root/package/bilingual-source.mkv"
  transcode_source="$work_root/package/bilingual-source.mkv"
fi

echo "Building a source-aware adaptive HLS package; no rendition will upscale the source."
python3 "$repo_root/tools/losp-media-video/transcode-hls.py" "$transcode_source" "$work_root/package/hls"
master="$work_root/package/hls/master.m3u8"
test -s "$master"
audio_renditions="$(grep -c '^#EXT-X-MEDIA:TYPE=AUDIO' "$master" || true)"
(( audio_renditions >= 1 )) || { echo "::error::The HLS master has no real audio tracks."; exit 1; }
if [[ "$include_dub" == true ]]; then
  (( audio_renditions >= 2 )) || { echo "::error::The HLS master is missing the generated second audio track."; exit 1; }
fi

python3 - "$catalog_file" "$work_root/package" "$video_id" "$run_id" "$source_key" "$source_filename" "$source_language" "$target_language" "$include_dub" <<'PY'
from datetime import datetime, timezone
from pathlib import Path
import json
import mimetypes
import sys
import uuid

catalog_path, package_path = Path(sys.argv[1]), Path(sys.argv[2])
video_id, run_id, source_key, source_filename = sys.argv[3:7]
source_language, target_language, include_dub = sys.argv[7:10]
record = json.loads(catalog_path.read_text(encoding="utf-8"))
source_size = int(record.get("sourceSize") or record.get("size") or 0)
hls = package_path / "hls"
master = hls / "master.m3u8"
now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
run_tag = "".join(char for char in run_id if char.isalnum() or char in "-_")[:80]
root_key = f"media/{video_id}/processed/{run_tag}/master.m3u8"

def content_type(path):
    suffix = Path(path).suffix.lower()
    return {
        ".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t",
        ".m4s": "video/iso.segment", ".m4a": "audio/mp4",
        ".vtt": "text/vtt; charset=utf-8", ".ttml": "application/ttml+xml",
        ".mpd": "application/dash+xml",
    }.get(suffix, mimetypes.guess_type(str(path))[0] or "application/octet-stream")

upload_rows, uploaded_keys, stream_assets = [], [], []
for local in sorted(path for path in hls.rglob("*") if path.is_file() and path != master):
    relative = local.relative_to(hls).as_posix()
    asset_id = str(uuid.uuid4())
    key = f"media/{asset_id}/original"
    item = {
        "id": asset_id, "key": key, "storageProvider": "r2-eu",
        "kind": "stream-segment", "parentId": video_id, "streamPath": relative,
        "filename": relative, "title": relative, "contentType": content_type(local),
        "size": local.stat().st_size, "visibility": "admins", "language": "und",
        "createdAt": now, "updatedAt": now,
    }
    destination = package_path / "records" / f"stream-{asset_id}.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    upload_rows.extend(((key, str(local)), (f"stream-assets/{asset_id}.json", str(destination))))
    uploaded_keys.extend((key, f"stream-assets/{asset_id}.json"))
    stream_assets.append({"id": asset_id, "path": relative})

existing_subtitles = [row for row in record.get("subtitles", []) if isinstance(row, dict)]
generated_subtitles = []
for language, code, label, file_name in (
    (source_language, "eng" if source_language == "en" else "fra", "English" if source_language == "en" else "Français", "source.vtt"),
    (target_language, "eng" if target_language == "en" else "fra", "English" if target_language == "en" else "Français", "translated.vtt"),
):
    local = package_path / file_name
    asset_id = str(uuid.uuid4())
    key = f"media/{asset_id}/original"
    item = {
        "id": asset_id, "key": key, "storageProvider": "r2-eu",
        "kind": "subtitle", "parentId": video_id, "filename": f"generated-{code}.vtt",
        "title": f"{label} (automatique, à relire)", "contentType": "text/vtt; charset=utf-8",
        "size": local.stat().st_size, "language": language, "format": "vtt",
        "visibility": "admins", "generatedBy": "losp-video-cloud", "createdAt": now, "updatedAt": now,
    }
    destination = package_path / "records" / f"subtitle-{asset_id}.json"
    destination.write_text(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    upload_rows.extend(((key, str(local)), (f"catalog/{asset_id}.json", str(destination))))
    uploaded_keys.extend((key, f"catalog/{asset_id}.json"))
    generated_subtitles.append({"id": asset_id, "label": item["title"], "language": language, "format": "vtt"})

record["sourceKey"] = record.get("sourceKey") or source_key
record["sourceFilename"] = record.get("sourceFilename") or source_filename
record["sourceSize"] = source_size
record["key"] = root_key
record["contentType"] = "application/vnd.apple.mpegurl"
record["streamPath"] = "master.m3u8"
record["streamAssets"] = stream_assets
record["size"] = master.stat().st_size
record["subtitles"] = existing_subtitles + generated_subtitles
record["generatedSubtitleIds"] = [row["id"] for row in generated_subtitles]
record["processing"] = {
    "engine": "GitHub Actions hosted runner", "status": "admin-review",
    "sourceLanguage": source_language, "targetLanguage": target_language,
    "dubbed": include_dub == "true", "updatedAt": now,
}
record["updatedAt"] = now

root_file = package_path / "records" / "root.json"
root_file.write_text(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
upload_rows.append((root_key, str(master)))
uploaded_keys.append(root_key)
payload = sum(Path(file_name).stat().st_size for _, file_name in upload_rows)
(package_path / "upload.tsv").write_text("".join(f"{key}\t{file_name}\n" for key, file_name in upload_rows), encoding="utf-8")
(package_path / "uploaded-keys.txt").write_text("".join(key + "\n" for key in uploaded_keys), encoding="utf-8")
(package_path / "root-record-path.txt").write_text(str(root_file), encoding="utf-8")
(package_path / "payload-size.txt").write_text(str(payload), encoding="ascii")
print(f"Prepared {len(stream_assets)} HLS assets and two administrator-review subtitle tracks.")
print(f"R2 package size, including playlist and captions: {payload / 1_000_000:.1f} MB.")
PY

payload_bytes="$(cat "$work_root/package/payload-size.txt")"
(( payload_bytes > 0 && payload_bytes < max_media_bytes )) || { echo "::error::Prepared package is empty or exceeds the 3.9 GB app cap."; exit 1; }
remote_bytes=0
cursor=""
while :; do
  page="$work_root/r2-list.json"
  query="per_page=1000"
  [[ -z "$cursor" ]] || query="$query&cursor=$cursor"
  curl --fail --silent --show-error --get "$api_base" \
    --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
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
  echo "::error::Existing R2 media plus this output exceed the 3.9 GB LoSP Media cap; nothing was uploaded."
  exit 1
}

: > "$uploaded_keys"
upload_started=true
echo "Uploading verified private HLS, track and subtitle objects to the existing R2 bucket."
while IFS=$'\t' read -r key file_path; do
  [[ "$key" == "catalog/$video_id.json" ]] && continue
  "$wrangler" r2 object put "losp-media/$key" --file="$file_path" --remote --jurisdiction eu >/dev/null
  if grep -Fxq "$key" "$work_root/package/uploaded-keys.txt"; then
    printf '%s\n' "$key" >> "$uploaded_keys"
  fi
done < "$work_root/package/upload.tsv"

echo "Committing the processed draft to the protected catalogue."
root_record_path="$(cat "$work_root/package/root-record-path.txt")"
"$wrangler" r2 object put "losp-media/catalog/$video_id.json" --file="$root_record_path" --remote --jurisdiction eu >/dev/null
publish_complete=true
{
  echo "## LoSP Video — cloud processing complete"
  echo ""
  echo "- Source: administrator-only catalogue draft \`$video_id\`."
  echo "- Processing: Whisper.cpp transcript, Argos translated captions, FFmpeg HLS."
  if [[ "$include_dub" == true ]]; then
    echo "- Dub: Piper voice track over the Demucs-separated accompaniment; HLS master includes the additional audio rendition."
  else
    echo "- Dub: skipped by the administrator; existing source audio renditions were preserved."
  fi
  echo "- Generated captions are attached as administrator-only tracks and marked for review."
  echo "- Adaptive outputs were source-aware and were not upscaled."
  echo "- R2 preflight: current $((remote_bytes / 1000000)) MB + package $((payload_bytes / 1000000)) MB below the 3.9 GB app cap."
  echo "- The processed video remains private for administrator review before publication."
} >> "$GITHUB_STEP_SUMMARY"
echo "Cloud processing complete; review the administrator-only video before publishing."
