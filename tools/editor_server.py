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
import year_stats  # noqa: E402
import sync_youtube  # noqa: E402
import urllib.parse  # noqa: E402
import urllib.request  # noqa: E402

OVERRIDES = ROOT / "data" / "overrides.json"
BANNERS = ROOT / "assets" / "banners"
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
PORT = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8765
MILESTONES = ROOT / "data" / "milestones.json"
UPLOAD_DIRS = {"banners": ROOT / "assets" / "banners", "milestones": ROOT / "assets" / "milestones",
               "years": ROOT / "assets" / "years", "challenges": ROOT / "assets" / "challenges"}
PUBLISH_PATHS = ["data", "assets/banners", "assets/milestones", "assets/years", "assets/challenges", "assets/history", "assets/studios"]
CHALLENGES = ROOT / "data" / "challenges.json"
PROFILE = ROOT / "data" / "profile.json"
ALLTIME = ROOT / "data" / "alltime.json"
HISTORY = ROOT / "data" / "history.json"
HISTORY_IMAGES = ROOT / "assets" / "history"
IMG_HOSTS = {"cdn.myanimelist.net"}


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


MOODS = {"tender", "bittersweet", "melancholic", "hopeful", "playful", "mysterious", "nostalgic"}


_LOUDNESS = {}


def yt_loudness(video_id):
    """Volumen de un vídeo respecto al nivel de referencia de YouTube (dB, >0 = más fuerte).
    La web lo usa para que todas las OST suenen igual de fuerte. None si no se puede leer."""
    if video_id not in _LOUDNESS:
        try:
            req = urllib.request.Request(f"https://www.youtube.com/watch?v={video_id}",
                                         headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "en"})
            with urllib.request.urlopen(req, timeout=15) as r:
                html = r.read().decode("utf-8", "replace")
            m = re.search(r'"loudnessDb":(-?[\d.]+)', html)
            _LOUDNESS[video_id] = round(float(m.group(1)), 2) if m else None
        except Exception as e:
            print(f"Could not read the loudness of {video_id}: {e}")
            return None
    return _LOUDNESS[video_id]


def clean_sound(entry, data):
    """OST de YouTube (anime) o melodía (manga) de una ficha del historial."""
    ost, mel = data.get("ost"), data.get("melody")
    if entry["kind"] == "anime" and isinstance(ost, dict) and ost.get("youtube"):
        if not re.fullmatch(r"[\w-]{11}", str(ost["youtube"])):
            raise ValueError("Invalid YouTube link")
        old = entry.get("ost") if isinstance(entry.get("ost"), dict) else {}
        loud = ost.get("loudness") if isinstance(ost.get("loudness"), (int, float)) else None
        if loud is None and old.get("youtube") == ost["youtube"]:
            loud = old.get("loudness")
        if loud is None:
            loud = yt_loudness(ost["youtube"])
        entry["ost"] = {"youtube": ost["youtube"], "start": max(0, int(ost.get("start") or 0)),
                        "title": str(ost.get("title") or "").strip()[:120]}
        if loud is not None:
            entry["ost"]["loudness"] = loud
    else:
        entry.pop("ost", None)
    if entry["kind"] == "manga" and isinstance(mel, dict) and mel.get("mood") in MOODS:
        entry["melody"] = {"mood": mel["mood"]}
    else:
        entry.pop("melody", None)


def save_history_sounds(data):
    """Pestaña History del editor: cambia OST/melodías y borra las fichas quitadas (con su imagen)."""
    hist = json.loads(HISTORY.read_text(encoding="utf-8")) if HISTORY.exists() else {"entries": []}
    incoming = {e.get("id"): e for e in data.get("entries", []) if isinstance(e, dict)}
    kept = []
    for e in hist["entries"]:
        new = incoming.get(e.get("id"))
        if new is None:
            img = ROOT / e.get("image", "")
            if img.is_file() and img.resolve().parent == HISTORY_IMAGES.resolve():
                img.unlink()
            continue
        clean_sound(e, new)
        kept.append(e)
    hist["entries"] = kept
    HISTORY.write_text(json.dumps(hist, ensure_ascii=False, indent=1), encoding="utf-8")


def add_to_history(data):
    """Guarda una ficha de Templates en data/history.json y su imagen en assets/history/."""
    import base64
    kind = data.get("kind")
    title = str(data.get("title") or "").strip()
    end = str(data.get("end") or "")
    start = str(data.get("start") or end)
    if kind not in ("anime", "manga") or not title:
        raise ValueError("Missing title or type")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", end) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", start):
        raise ValueError("Set the end date first")
    m = re.fullmatch(r"data:image/(webp|jpeg|png);base64,(.+)", str(data.get("image") or ""), re.S)
    if not m:
        raise ValueError("Missing card image")
    video = str(data.get("video") or "")
    if video and not re.fullmatch(r"https://i\.imgur\.com/\w+\.mp4", video):
        raise ValueError("Invalid Imgur video link")
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40] or "entry"
    eid = f"{end}-{kind}-{slug}"
    ext = {"jpeg": "jpg"}.get(m.group(1), m.group(1))
    HISTORY_IMAGES.mkdir(parents=True, exist_ok=True)
    for old in HISTORY_IMAGES.glob(f"{eid}.*"):
        old.unlink()
    (HISTORY_IMAGES / f"{eid}.{ext}").write_bytes(base64.b64decode(m.group(2)))
    hist = json.loads(HISTORY.read_text(encoding="utf-8")) if HISTORY.exists() else {"entries": []}
    prev = next((e for e in hist["entries"] if e.get("id") == eid), {})
    entry = {"id": eid, "kind": kind, "title": title, "score": data.get("score"), "start": start, "end": end,
             "image": f"assets/history/{eid}.{ext}", "video": video or prev.get("video", ""),
             "details": data.get("details") if isinstance(data.get("details"), dict) else {}}
    if not entry["video"]:
        del entry["video"]
    # Si no llega música nueva se conserva la que tenía (se quita desde la pestaña History)
    data = {**data, "ost": data.get("ost") or prev.get("ost"), "melody": data.get("melody") or prev.get("melody")}
    clean_sound(entry, data)
    hist["entries"] = [e for e in hist["entries"] if e.get("id") != eid] + [entry]
    hist["entries"].sort(key=lambda e: (e.get("end", ""), e.get("id", "")), reverse=True)
    HISTORY.write_text(json.dumps(hist, ensure_ascii=False, indent=1), encoding="utf-8")
    return entry, bool(prev)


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

    def _save_image(self, kind, name):
        ext = IMAGE_TYPES.get((self.headers.get("Content-Type") or "").split(";")[0])
        if not ext:
            raise ValueError("Use a JPG, PNG, WEBP or GIF image")
        folder = UPLOAD_DIRS[kind]
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob(f"{name}.*"):
            old.unlink()
        path = folder / f"{name}.{ext}"
        path.write_bytes(self._body())
        return f"assets/{kind}/{path.name}"

    def do_GET(self):
        if self.path == "/api/private-tabs":
            # Pestañas privadas del editor (carpeta private/, que git ignora: nunca llega a GitHub)
            f = ROOT / "private" / "tabs.json"
            tabs = json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
            return self._json(200, {"ok": True, "tabs": tabs})
        if self.path.startswith("/api/year/"):
            m = re.fullmatch(r"/api/year/(\d{4})", self.path)
            if not m:
                return self._json(404, {"ok": False, "error": "Unknown route"})
            try:
                return self._json(200, {"ok": True, "data": year_stats.live(int(m.group(1)))})
            except Exception as e:
                return self._json(400, {"ok": False, "error": str(e)})
        if self.path.startswith("/api/img/"):
            # Proxy de portadas de MAL: así el navegador puede exportar la plantilla a PNG.
            # La URL original va en la ruta (no en ?u=) porque html-to-image cachea ignorando la query.
            url = urllib.parse.unquote(self.path[len("/api/img/"):])
            parts = urllib.parse.urlsplit(url)
            if parts.scheme != "https" or parts.hostname not in IMG_HOSTS:
                return self._json(400, {"ok": False, "error": "Image host not allowed"})
            try:
                req = urllib.request.Request(url, headers={"User-Agent": sync_mal.UA})
                with urllib.request.urlopen(req, timeout=20) as r:
                    body, ctype = r.read(), r.headers.get("Content-Type", "image/jpeg")
            except Exception as e:
                return self._json(502, {"ok": False, "error": str(e)})
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return None
        return super().do_GET()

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

            if self.path == "/api/milestones":
                data = json.loads(self._body())
                if not isinstance(data, dict) or not isinstance(data.get("milestones"), list):
                    raise ValueError("Invalid format")
                for m in data["milestones"]:
                    if not isinstance(m.get("n"), int) or not isinstance(m.get("malId"), int):
                        raise ValueError("Each milestone needs a number and an anime")
                data["milestones"].sort(key=lambda m: m["n"])
                MILESTONES.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
                return self._json(200, {"ok": True})

            m = re.fullmatch(r"/api/year/(\d{4})(/freeze)?", self.path)
            if m:
                year = int(m.group(1))
                if m.group(2):
                    return self._json(200, {"ok": True, "data": year_stats.freeze(year)})
                picks = json.loads(self._body())
                if not isinstance(picks, dict):
                    raise ValueError("Invalid format")
                data = year_stats.load_year(year)
                data["picks"] = picks
                if data.get("frozen") and data.get("stats"):   # año cerrado: solo cambian tus elecciones
                    year_stats.apply_picks(data["stats"], picks)
                year_stats.save_year(data)
                return self._json(200, {"ok": True})

            if self.path == "/api/challenges":
                data = json.loads(self._body())
                if not isinstance(data, dict) or not isinstance(data.get("groups"), list):
                    raise ValueError("Invalid format")
                for g in data["groups"]:
                    g["entries"].sort(key=lambda e: -int(e.get("year") or 0))
                CHALLENGES.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
                return self._json(200, {"ok": True})

            if self.path == "/api/alltime":
                data = json.loads(self._body())
                if not isinstance(data, dict) or not isinstance(data.get("order"), list):
                    raise ValueError("Invalid format")
                ALLTIME.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
                return self._json(200, {"ok": True})

            if self.path == "/api/history":
                data = json.loads(self._body())
                entry, replaced = add_to_history(data)
                msg = "Saved locally"
                if data.get("publish"):
                    try:
                        msg = publish()
                    except Exception as e:  # sin conexión: queda guardada y sale con el próximo Publish
                        msg = f"Saved locally; publish failed ({e})"
                return self._json(200, {"ok": True, "entry": entry, "replaced": replaced, "message": msg})

            if self.path == "/api/history-data":
                data = json.loads(self._body())
                if not isinstance(data, dict) or not isinstance(data.get("entries"), list):
                    raise ValueError("Invalid format")
                save_history_sounds(data)
                return self._json(200, {"ok": True})

            if self.path == "/api/profile":
                data = json.loads(self._body())
                if not isinstance(data, dict):
                    raise ValueError("Invalid format")
                PROFILE.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
                return self._json(200, {"ok": True})

            m = re.fullmatch(r"/api/upload/(banners|milestones|years|challenges)/([a-z0-9-]{1,40})", self.path)
            if m:
                return self._json(200, {"ok": True, "path": self._save_image(m.group(1), m.group(2))})

            if self.path == "/api/sync":
                sync_mal.main()
                try:
                    sync_youtube.main()
                except Exception as e:  # YouTube caído no debe impedir sincronizar MAL
                    print(f"YouTube sync failed: {e}")
                return self._json(200, {"ok": True})

            m = re.fullmatch(r"/api/banner/(\d{4})", self.path)  # Yearly Ranks
            if m:
                return self._json(200, {"ok": True, "path": self._save_image("banners", m.group(1))})

            self._json(404, {"ok": False, "error": "Unknown route"})
        except Exception as e:  # el editor muestra el mensaje
            self._json(400, {"ok": False, "error": str(e)})


def port_in_use(port):
    # IPv4 e IPv6: "localhost" puede ir a cualquiera de los dos
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(family) as s:
                s.settimeout(0.5)
                if s.connect_ex((host, port)) == 0:
                    return True
        except OSError:  # equipo sin IPv6
            pass
    return False


def is_editor(port):
    """True si lo que responde en ese puerto es este editor y no otro programa."""
    try:
        with urllib.request.urlopen(f"http://localhost:{port}/api/private-tabs", timeout=3) as r:
            return "tabs" in json.loads(r.read())
    except Exception:
        return False


def find_port():
    """(puerto, ya_abierto): el editor si ya está abierto; si no, el primer puerto libre desde PORT."""
    free = None
    for port in range(PORT, PORT + 5):
        if not port_in_use(port):
            free = free or port
        elif is_editor(port):
            return port, True
    if free is None:
        sys.exit(f"Ports {PORT}-{PORT + 4} are all in use by other programs. Close one and try again.")
    return free, False


if __name__ == "__main__":
    port, running = find_port()
    URL = f"http://localhost:{port}/editor.html"
    if running:
        print("The editor is already running; opening it in the browser.")
        if "--no-browser" not in sys.argv:
            webbrowser.open(URL)
        sys.exit(0)
    if port != PORT:
        print(f"Port {PORT} is in use by another program; using {port} instead.")
    pull_latest()
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Editor running at {URL}")
    print("Keep this window open while you edit. Close it to stop the editor.")
    if "--no-browser" not in sys.argv:
        webbrowser.open(URL)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
