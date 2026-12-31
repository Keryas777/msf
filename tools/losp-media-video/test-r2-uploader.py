#!/usr/bin/env python3
import importlib.util
import json
from pathlib import Path
import tempfile
import threading
import unittest


script_path = Path(__file__).with_name("upload-r2-objects.py")
spec = importlib.util.spec_from_file_location("losp_r2_uploader", script_path)
uploader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(uploader)


class FakeResponse:
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return b'{"success":true,"result":{}}'


class R2UploaderTests(unittest.TestCase):
    def test_uploads_assets_concurrently_and_publishes_video_record_last(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            rows = []
            for index in range(12):
                item = root / f"asset-{index}.vtt"
                item.write_text(f"WEBVTT {index}", encoding="utf-8")
                rows.append((f"media/{index:036d}/original", item))
            root_record = root / "root.json"
            root_record.write_text(json.dumps({
                "id": "00000000-0000-0000-0000-000000000001",
                "kind": "video",
                "streamPath": "master.m3u8",
            }), encoding="utf-8")
            rows.append(("catalog/00000000-0000-0000-0000-000000000001.json", root_record))
            upload_tsv = root / "upload.tsv"
            upload_tsv.write_text(
                "".join(f"{key}\t{path}\n" for key, path in rows),
                encoding="utf-8",
            )
            uploaded_keys = root / "uploaded.txt"
            calls = []
            calls_lock = threading.Lock()

            def fake_open(request, timeout):
                self.assertEqual(timeout, 300)
                self.assertEqual(request.get_method(), "PUT")
                self.assertEqual(request.get_header("Authorization"), "Bearer test-token")
                self.assertEqual(request.get_header("Cf-r2-jurisdiction"), "eu")
                with calls_lock:
                    calls.append(request.full_url)
                return FakeResponse()

            count, total_bytes = uploader.upload_files(
                upload_tsv, uploaded_keys, "test-token", "account",
                max_workers=4, opener=fake_open,
            )
            self.assertEqual(count, len(rows))
            self.assertEqual(total_bytes, sum(path.stat().st_size for _, path in rows))
            self.assertEqual(len(calls), len(rows))
            self.assertTrue(calls[-1].endswith("catalog/00000000-0000-0000-0000-000000000001.json"))
            self.assertEqual(
                uploaded_keys.read_text(encoding="utf-8").splitlines()[-1],
                "catalog/00000000-0000-0000-0000-000000000001.json",
            )

    def test_rejects_path_traversal_before_network_access(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            local_file = root / "object"
            local_file.write_text("test", encoding="utf-8")
            upload_tsv = root / "upload.tsv"
            upload_tsv.write_text(f"media/../catalog/item.json\t{local_file}\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                uploader.upload_files(upload_tsv, root / "uploaded.txt", "test-token", "account")


if __name__ == "__main__":
    unittest.main()
