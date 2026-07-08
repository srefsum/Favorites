#!/usr/bin/env python3
"""Local dev server: static files + Perl CGI for Favorites editor."""

from __future__ import annotations

import os
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

ROOT = Path(__file__).resolve().parent.parent
HOST = "127.0.0.1"
PORT = 8765
CGI_SCRIPT = ROOT / "cgi" / "api.cgi"

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".opml": "application/xml; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
}


def find_perl() -> str:
    for candidate in ("perl", "perl.exe"):
        try:
            result = subprocess.run(
                [candidate, "-v"],
                capture_output=True,
                text=True,
                check=False,
            )
            if result.returncode == 0:
                return candidate
        except OSError:
            continue
    raise RuntimeError("Perl not found. Install Strawberry Perl or add perl to PATH.")


PERL = find_perl()


class DevHandler(BaseHTTPRequestHandler):
    server_version = "FavoritesDev/1.0"

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def do_GET(self) -> None:
        if self._is_cgi_request():
            self._run_cgi("GET")
            return
        self._serve_static()

    def do_POST(self) -> None:
        if self._is_cgi_request():
            self._run_cgi("POST")
            return
        self.send_error(405, "Method Not Allowed")

    def _is_cgi_request(self) -> bool:
        path = urlparse(self.path).path
        return path in ("/cgi/api.cgi", "/cgi-bin/api.cgi")

    def _run_cgi(self, method: str) -> None:
        if not CGI_SCRIPT.is_file():
            self.send_error(500, "CGI script not found")
            return

        parsed = urlparse(self.path)
        query = parsed.query
        content_length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(content_length) if content_length > 0 else b""

        env = os.environ.copy()
        env.update(
            {
                "REQUEST_METHOD": method,
                "SCRIPT_NAME": "/cgi/api.cgi",
                "SCRIPT_FILENAME": str(CGI_SCRIPT),
                "SERVER_SOFTWARE": self.server_version,
                "SERVER_NAME": HOST,
                "SERVER_PORT": str(PORT),
                "GATEWAY_INTERFACE": "CGI/1.1",
                "SERVER_PROTOCOL": self.request_version,
                "QUERY_STRING": query,
                "CONTENT_LENGTH": str(len(body)),
                "REMOTE_ADDR": self.client_address[0],
                "PATH_INFO": "",
                "PATH_TRANSLATED": "",
            }
        )

        content_type = self.headers.get("Content-Type")
        if content_type:
            env["CONTENT_TYPE"] = content_type

        try:
            completed = subprocess.run(
                [PERL, str(CGI_SCRIPT)],
                input=body,
                capture_output=True,
                env=env,
                cwd=str(CGI_SCRIPT.parent),
                check=False,
            )
        except OSError as exc:
            self.send_error(500, f"Failed to run CGI: {exc}")
            return

        stdout = completed.stdout
        stderr = completed.stderr

        if stderr:
            sys.stderr.write(stderr.decode("utf-8", errors="replace"))

        if completed.returncode != 0 and not stdout:
            self.send_error(500, f"CGI exited with code {completed.returncode}")
            return

        header_bytes, _, response_body = stdout.partition(b"\r\n\r\n")
        if not response_body and b"\n\n" in stdout:
            header_bytes, _, response_body = stdout.partition(b"\n\n")

        headers: dict[str, str] = {}
        status = "200 OK"
        for line in header_bytes.decode("utf-8", errors="replace").splitlines():
            if ":" not in line:
                if line.upper().startswith("HTTP/"):
                    parts = line.split(None, 2)
                    if len(parts) >= 2:
                        status = parts[1] + (" " + parts[2] if len(parts) > 2 else "")
                continue
            name, value = line.split(":", 1)
            headers[name.strip()] = value.strip()

        status_code = int(status.split()[0]) if status.split() else 200
        self.send_response(status_code)
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        if response_body:
            self.wfile.write(response_body)

    def _serve_static(self) -> None:
        parsed = urlparse(self.path)
        request_path = unquote(parsed.path)
        if request_path in ("", "/"):
            request_path = "/index.html"

        rel = request_path.lstrip("/")
        file_path = (ROOT / rel).resolve()

        try:
            file_path.relative_to(ROOT)
        except ValueError:
            self.send_error(403, "Forbidden")
            return

        if not file_path.is_file():
            self.send_error(404, "Not Found")
            return

        data = file_path.read_bytes()
        ext = file_path.suffix.lower()
        content_type = MIME_TYPES.get(ext, "application/octet-stream")

        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    os.chdir(ROOT)
    server = ThreadingHTTPServer((HOST, PORT), DevHandler)
    url = f"http://{HOST}:{PORT}/index.html"
    print(f"Serving on {url}")
    print(f"Project root: {ROOT}")
    print(f"Perl: {PERL}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
        server.server_close()


if __name__ == "__main__":
    main()
