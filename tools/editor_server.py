"""Servidor local del editor. Solo escucha en tu ordenador (127.0.0.1).

Uso: doble clic en "Open Editor.bat" (o  python tools/editor_server.py).
Abre el navegador solo. Si ya estaba abierto, solo abre otra pestaña.
"""
import json
import re
import socket
import subprocess
import sys
import time
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import sync_mal  # noqa: E402

OVERRIDES = ROOT / "data" / "overrides.json"
BANNERS = ROOT / "assets" / "banners"
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
PORT = 8765
URL = f"http://localhost:{PORT}/editor.html"
PUBLISH_PATHS = ["data", "assets/banners"]


def git(*args):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip() or f"git {args[0]} failed")
    return r.stdout.strip()


def publish():
    existing = [p for p in PUBLISH_PATHS if (ROOT / p).exists()]
    if not git("status", "--porcelain", "--", *existing):
        return "Nothing new to publish"
    git("add", "-A", "--", *existing)
    git("commit", "-m", f"Update from editor ({time.strftime('%Y-%m-%d %H:%M')})")
    # GitHub sincroniza MAL solo cada pocas horas: trae esos commits antes de subir.
    # Si los dos tocaron mal.json, gana tu versión local (ambas son copias de MAL).
    git("pull", "--rebase", "--autostash", "-X", "theirs")
    git("push")
    return "Published"


def pull_latest():
    """Trae lo que haya sincronizado GitHub mientras el editor estaba cerrado."""
    try:
        git("pull", "--rebase", "--autostash")
        print("Up to date with GitHub.")
    except Exception as e:  # sin conexión, etc.: se puede editar igual
        print(f"Could not update from GitHub ({e.__class__.__name__}); editing local copy.")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 15 * 1024 * 1024:
            raise ValueError("File too large (max 15 MB)")
        return self.rfile.read(n)

    def do_POST(self):
        try:
            if self.path == "/api/overrides":
                data = json.loads(self._body())
                if not isinstance(data, dict):
                    raise ValueError("Invalid format")
                data.setdefault("years", {})
                data.setdefault("entries", {})
                OVERRIDES.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
                return self._json(200, {"ok": True})

            if self.path == "/api/ping":
                return self._json(200, {"ok": True})

            if self.path == "/api/publish":
                return self._json(200, {"ok": True, "message": publish()})

            if self.path == "/api/sync":
                sync_mal.main()
                return self._json(200, {"ok": True})

            m = re.fullmatch(r"/api/banner/(\d{4})", self.path)
            if m:
                ext = IMAGE_TYPES.get((self.headers.get("Content-Type") or "").split(";")[0])
                if not ext:
                    raise ValueError("Use a JPG, PNG, WEBP or GIF image")
                BANNERS.mkdir(parents=True, exist_ok=True)
                for old in BANNERS.glob(f"{m.group(1)}.*"):
                    old.unlink()
                path = BANNERS / f"{m.group(1)}.{ext}"
                path.write_bytes(self._body())
                return self._json(200, {"ok": True, "path": f"assets/banners/{path.name}"})

            self._json(404, {"ok": False, "error": "Unknown route"})
        except Exception as e:  # el editor muestra el mensaje
            self._json(400, {"ok": False, "error": str(e)})


def already_running():
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", PORT)) == 0


if __name__ == "__main__":
    if already_running():
        print("The editor is already running; opening it in the browser.")
        if "--no-browser" not in sys.argv:
            webbrowser.open(URL)
        sys.exit(0)
    pull_latest()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Editor running at {URL}")
    print("Keep this window open while you edit. Close it to stop the editor.")
    if "--no-browser" not in sys.argv:
        webbrowser.open(URL)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
