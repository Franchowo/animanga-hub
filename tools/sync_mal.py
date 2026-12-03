"""Descarga la lista pública de MyAnimeList y genera data/mal.json.

Uso:  python tools/sync_mal.py [usuario]
Se guardan todos los completados (los que no tienen nota, con score 0: Yearly Ranks los ignora,
Milestones sí los cuenta). El año es el de emisión (temporada de MAL, o el año de inicio si MAL
no tiene temporada, p. ej. películas y OVAs).

También detecta hitos nuevos (cada 50 completados) y los apunta en data/milestones.json.
"""
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

_args = [a for a in sys.argv[1:] if not a.startswith("--")]
USER = _args[0] if _args else "Franchowo"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "mal.json"
MILESTONES = ROOT / "data" / "milestones.json"
STEP = 50
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AnimangaHub/1.0"
COMPLETED = 2


def fetch_all(user):
    items, offset = [], 0
    while True:
        url = f"https://myanimelist.net/animelist/{user}/load.json?status=7&offset={offset}"
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=30) as r:
            page = json.load(r)
        items += page
        if len(page) < 300:
            return items
        offset += 300
        time.sleep(1.5)  # ser amables con MAL


def big_cover(url):
    # .../r/192x272/images/anime/1624/159991.jpg?s=...  ->  .../images/anime/1624/159991l.jpg
    if not url:
        return None
    url = re.sub(r"/r/\d+x\d+", "", url).split("?")[0]
    return re.sub(r"\.(jpg|webp)$", r"l.\1", url)


def air_year(e):
    season = e.get("anime_season") or {}
    if season.get("year"):
        return int(season["year"])
    s = e.get("anime_start_date_string") or ""
    m = re.search(r"(\d{2})$", s)
    if m:
        yy = int(m.group(1))
        return 2000 + yy if yy < 50 else 1900 + yy
    return None


def iso_date(s):
    """MAL da 'DD-MM-YY' (según tu configuración de MAL) -> 'YYYY-MM-DD'."""
    m = re.fullmatch(r"(\d{2})-(\d{2})-(\d{2})", s or "")
    if not m:
        return None
    d, mo, yy = m.groups()
    year = 2000 + int(yy) if int(yy) < 50 else 1900 + int(yy)
    return f"{year}-{mo}-{d}"


def detect_milestones(raw, old_ids, total):
    """Apunta los hitos que se han cruzado desde la última sincronización.

    Los hitos pasados no se pueden deducir de las fechas (faltan fechas antiguas), así que solo se
    detectan hacia delante: si antes había 1029 y ahora 1051, el anime nº 1050 es el 21º de los
    nuevos, ordenados por fecha de finalización y, a igualdad, por cuándo lo marcaste en MAL.
    """
    if not MILESTONES.exists() or not old_ids:
        return []
    data = json.loads(MILESTONES.read_text(encoding="utf-8"))
    have = {m["n"] for m in data["milestones"]}
    last = max(have, default=0)
    prev = len(old_ids)
    fresh = [e for e in raw if e.get("status") == COMPLETED and e["anime_id"] not in old_ids]
    fresh.sort(key=lambda e: (iso_date(e.get("finish_date_string")) or "9999", e.get("updated_at") or 0))
    added = []
    n = (prev // STEP + 1) * STEP
    while n <= total:
        k = n - prev - 1
        if n > last and n not in have and 0 <= k < len(fresh):
            e = fresh[k]
            data["milestones"].append({"n": n, "malId": e["anime_id"], "auto": True})
            added.append((n, e["anime_title"]))
        n += STEP
    if added:
        data["milestones"].sort(key=lambda m: m["n"])
        MILESTONES.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    return added


def main():
    raw = fetch_all(USER)
    entries = []
    for e in raw:
        if e.get("status") != COMPLETED:
            continue
        entries.append({
            "malId": e["anime_id"],
            "title": str(e.get("anime_title")),  # MAL devuelve número en títulos como "86"
            "titleEn": str(e["anime_title_eng"]) if e.get("anime_title_eng") else None,
            "year": air_year(e),
            "season": (e.get("anime_season") or {}).get("season"),
            "score": e.get("score") or 0,
            "malScore": e.get("anime_score_val") or None,
            "type": e.get("anime_media_type_string"),
            "episodes": e.get("anime_num_episodes") or None,
            "genres": [g["name"] for g in e.get("genres") or []],
            "studios": [s["name"] for s in e.get("anime_studios") or []],
            "cover": big_cover(e.get("anime_image_path")),
            "finished": iso_date(e.get("finish_date_string")),
        })
    entries.sort(key=lambda x: (-(x["year"] or 0), x["title"].lower()))

    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    added = detect_milestones(raw, {x["malId"] for x in old.get("entries", [])}, len(entries))
    for n, title in added:
        print(f"New milestone #{n}: {title}")

    # Evita commits inútiles: solo reescribe si cambia tu lista (no la nota media de MAL),
    # o una vez por semana para refrescar las notas de la comunidad.
    if old and not added and "--force" not in sys.argv:
        mine = lambda lst: [{k: v for k, v in x.items() if k != "malScore"} for x in lst]
        try:
            age_days = (time.time() - time.mktime(time.strptime(old["syncedAt"][:19], "%Y-%m-%dT%H:%M:%S"))) / 86400
        except (KeyError, ValueError):
            age_days = 999
        if mine(old.get("entries", [])) == mine(entries) and age_days < 7:
            print(f"No changes in your list ({len(entries)} anime); nothing written.")
            return False

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "user": USER,
        "syncedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "entries": entries,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    no_year = sum(1 for x in entries if not x["year"])
    print(f"{len(raw)} in list, {len(entries)} completed ({sum(1 for x in entries if x['score'])} scored) -> {OUT}  (no year: {no_year})")
    return True


if __name__ == "__main__":
    main()
