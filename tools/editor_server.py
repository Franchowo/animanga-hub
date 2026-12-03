"""Servidor local del editor. Solo escucha en tu ordenador (127.0.0.1).

Uso:  python tools/editor_server.py   y abre  http://localhost:8765/editor.html
La web pública es estática: este servidor solo sirve para guardar cambios en data/.
"""
import json
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import sync_mal  # noqa: E402

OVERRIDES = ROOT / "data" / "overrides.json"
BANNERS = ROOT / "assets" / "banners"
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
PORT = 8765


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


if __name__ == "__main__":
    print(f"Editor at http://localhost:{PORT}/editor.html  (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
