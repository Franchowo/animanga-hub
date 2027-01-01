"""Logos de los estudios que salen en el ranking (al menos 5 animes puntuados), desde su página de MAL.

Lo llama sync_mal.py: cuando un estudio nuevo entra en el ranking, baja su logo a assets/studios/ y lo
apunta en data/studios.json. Si MAL no tiene logo, la web muestra las iniciales y se reintenta al mes.
"""
import html
import json
import re
import time
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "studios.json"
LOGOS = ROOT / "assets" / "studios"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AnimangaHub/1.0"
MIN_SCORED = 5
RETRY_DAYS = 30


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
        return r.read()


def image_ext(b):
    if b.startswith(b"\x89PNG"):
        return "png"
    if b.startswith(b"\xff\xd8"):
        return "jpg"
    return "webp" if b[:4] == b"RIFF" and b[8:12] == b"WEBP" else None


def fetch_logo(sid):
    page = get(f"https://myanimelist.net/anime/producer/{sid}/").decode("utf-8", "replace")
    m = re.search(r'class="logo">\s*<img[^>]*?\b(?:data-)?src="(https://cdn\.myanimelist\.net/[^"]*company_logos/[^"]+)"', page)
    if not m:
        return None
    body = get(html.unescape(m.group(1)))
    ext = image_ext(body)
    if not ext:
        return None
    LOGOS.mkdir(parents=True, exist_ok=True)
    path = LOGOS / f"{sid}.{ext}"
    path.write_bytes(body)
    return f"assets/studios/{path.name}"


def main(raw):
    """raw: lista de MAL tal cual (trae el id de cada estudio)."""
    data = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    seen, ids = Counter(), {}
    for e in raw:
        if e.get("status") != 2 or not e.get("score"):
            continue
        for s in e.get("anime_studios") or []:
            seen[s["name"]] += 1
            ids[s["name"]] = s["id"]
    today = time.strftime("%Y-%m-%d", time.gmtime())
    limit = time.strftime("%Y-%m-%d", time.gmtime(time.time() - RETRY_DAYS * 86400))
    changed = False
    for name in sorted(n for n in seen if seen[n] >= MIN_SCORED):
        have = data.get(name) or {}
        if have.get("logo") and (ROOT / have["logo"]).exists():
            continue
        if not have.get("logo") and have.get("checked", "") > limit:
            continue
        try:
            logo = fetch_logo(ids[name])
        except Exception as e:   # sin conexión, etc.: se reintenta en la próxima sincronización
            print(f"Could not fetch the logo of {name}: {e}")
            continue
        data[name] = {"id": ids[name], "logo": logo, "checked": today}
        changed = True
        time.sleep(0.4)          # ser amables con MAL
    if changed:
        OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    return changed
