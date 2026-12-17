#!/usr/bin/env python3
"""Serve the tracked Vision laboratory assets locally. For LAN use trusted TLS."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import mimetypes
from pathlib import Path
import re
import ssl
from urllib.parse import urlsplit


def assets_from_page(directory):
    page = directory / "war-results-vision.html"
    names = re.findall(r'(?:src|href)="\./([A-Za-z0-9._-]+\.(?:js|css))(?:\?[^"]*)?"',
                       page.read_text(encoding="utf-8"))
    return {"/"+name: directory / name for name in [page.name, *names]}


def serve(directory, bind, port, cert, key):
    assets = assets_from_page(directory)
    class Preview(BaseHTTPRequestHandler):
        def do_GET(self):
            path = assets.get(urlsplit(self.path).path)
            if path is None or not path.is_file() or path.is_symlink():
                self.send_error(404)
                return
            body = path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            self.wfile.write(body)

    if bool(cert) != bool(key):
        raise SystemExit("Supply both --cert and --key.")
    if bind not in ("127.0.0.1", "localhost") and not cert:
        raise SystemExit("LAN mode requires --cert and --key for Safari SHA-256.")
    with ThreadingHTTPServer((bind, port), Preview) as server:
        if cert:
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(cert, key)
            server.socket = context.wrap_socket(server.socket,server_side=True)
        print(f"{'https' if cert else 'http'}://{bind}:{server.server_port}/war-results-vision.html", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--docs", type=Path, default=Path(__file__).resolve().parents[3] / "docs")
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--cert")
    parser.add_argument("--key")
    args = parser.parse_args()
    serve(args.docs.resolve(),args.bind,args.port,args.cert,args.key)
