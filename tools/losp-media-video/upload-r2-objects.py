#!/usr/bin/env python3
"""Upload LoSP R2 package objects concurrently; publish the video record last."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import mimetypes
import os
from pathlib import Path, PurePosixPath
import sys
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


MAX_OBJECT_BYTES = 300_000_000


def load_rows(tsv_path):
    rows = []
    for line_number, raw in enumerate(Path(tsv_path).read_text(encoding="utf-8").splitlines(), 1):
        if not raw:
            continue
        try:
            key, filename = raw.split("\t", 1)
        except ValueError as exc:
            raise ValueError(f"Invalid upload row {line_number}.") from exc
        parts = PurePosixPath(key).parts
        if (
            not key
            or len(key) > 1024
            or not parts
            or parts[0] not in {"media", "catalog", "stream-assets"}
            or any(part in {"", ".", ".."} for part in parts)
            or "\\" in key
        ):
            raise ValueError(f"Unsafe R2 object key on upload row {line_number}.")
        file_path = Path(filename)
        if not file_path.is_file():
            raise ValueError(f"Missing upload file on row {line_number}.")
        if file_path.stat().st_size > MAX_OBJECT_BYTES:
            raise ValueError(f"R2 API upload limit exceeded on row {line_number}.")
        rows.append((key, file_path))
    if not rows:
        raise ValueError("The upload package is empty.")
    return rows


def is_video_record(row):
    key, file_path = row
    if not key.startswith("catalog/") or not key.endswith(".json"):
        return False
    try:
        record = json.loads(file_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return False
    return record.get("kind") == "video" and bool(record.get("streamPath"))


def upload_files(tsv_path, uploaded_keys_path, token, account_id, max_workers=8, opener=urlopen):
    rows = load_rows(tsv_path)
    root_rows = [row for row in rows if is_video_record(row)]
    if len(root_rows) > 1:
        raise ValueError("The package has more than one publishable video record.")
    regular_rows = [row for row in rows if row not in root_rows]
    base = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets/losp-media/objects"
    written = 0
    byte_count = 0
    lock = threading.Lock()
    output_path = Path(uploaded_keys_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("", encoding="utf-8")

    def upload_one(row):
        nonlocal written, byte_count
        key, file_path = row
        body = file_path.read_bytes()
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
        url = f"{base}/{quote(key, safe='/')}"
        for attempt in range(5):
            request = Request(
                url,
                data=body,
                method="PUT",
                headers={
                    "Authorization": f"Bearer {token}",
                    "cf-r2-jurisdiction": "eu",
                    "Content-Type": content_type,
                },
            )
            try:
                with opener(request, timeout=300) as response:
                    response_body = response.read()
                    if not 200 <= response.status < 300:
                        raise RuntimeError(f"R2 returned HTTP {response.status} for {key}.")
                    try:
                        result = json.loads(response_body.decode("utf-8"))
                    except (UnicodeDecodeError, json.JSONDecodeError):
                        raise RuntimeError(f"R2 returned invalid metadata for {key}.")
                    if not result.get("success"):
                        raise RuntimeError(f"R2 rejected upload for {key}.")
                with lock:
                    with output_path.open("a", encoding="utf-8") as output:
                        output.write(key + "\n")
                    written += 1
                    byte_count += len(body)
                    if written % 50 == 0:
                        print(f"R2 upload progress: {written} objects, {byte_count / 1_000_000:.1f} MB.", flush=True)
                return
            except HTTPError as error:
                retryable = error.code == 429 or error.code >= 500
                retry_after = error.headers.get("Retry-After", "") if error.headers else ""
                if not retryable or attempt == 4:
                    raise RuntimeError(f"R2 upload failed with HTTP {error.code} for {key}.") from error
                try:
                    delay = min(60.0, max(1.0, float(retry_after)))
                except ValueError:
                    delay = min(30.0, 2.0 ** attempt)
                time.sleep(delay)
            except (URLError, TimeoutError, OSError) as error:
                if attempt == 4:
                    raise RuntimeError(f"R2 upload failed after retries for {key}.") from error
                time.sleep(min(30.0, 2.0 ** attempt))

    with ThreadPoolExecutor(max_workers=max(1, min(int(max_workers), 16))) as pool:
        futures = [pool.submit(upload_one, row) for row in regular_rows]
        try:
            for future in as_completed(futures):
                future.result()
        except Exception:
            for future in futures:
                future.cancel()
            raise

    for row in root_rows:
        upload_one(row)
    print(f"R2 upload complete: {written} objects, {byte_count / 1_000_000:.1f} MB.", flush=True)
    return written, byte_count


def main():
    if len(sys.argv) != 3:
        raise SystemExit("Usage: upload-r2-objects.py upload.tsv uploaded-keys.txt")
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    account_id = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    if not token or not account_id:
        raise SystemExit("Cloudflare credentials are required.")
    upload_files(sys.argv[1], sys.argv[2], token, account_id)


if __name__ == "__main__":
    main()
