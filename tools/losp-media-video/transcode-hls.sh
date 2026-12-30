#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: bash transcode-hls.sh input-video output-folder" >&2
  exit 2
fi

script_dir="$(cd -- "$(dirname -- "\${BASH_SOURCE[0]}")" && pwd)"
exec python3 "$script_dir/transcode-hls.py" "$1" "$2"
