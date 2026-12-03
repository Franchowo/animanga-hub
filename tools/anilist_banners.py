"""Banners anchos (≈1900×400) de AniList para tus animes, por id de MAL -> data/anilist.json.

Se usan como imagen por defecto en los banners de Yearly Ranks y en las tiras de Milestones:
mucha más calidad que estirar una portada vertical de MAL.
Solo pregunta por los animes que aún no conoce (los que no tienen banner se reintentan cada 30 días).
Uso: python tools/anilist_banners.py [--force]
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAL = ROOT / "data" / "mal.json"
OUT = ROOT / "data" / "anilist.json"
API = "https://graphql.anilist.co"
QUERY = "query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal bannerImage}}}"
RETRY_DAYS = 30


def ask(ids):
    body = json.dumps({"query": QUERY, "variables": {"ids": ids}}).encode()
    req = urllib.request.Request(API, data=body, headers={
        "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "AnimangaHub/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        media = json.load(r)["data"]["Page"]["media"]
    return {m["idMal"]: m["bannerImage"] for m in media if m.get("idMal")}


def main():
    ids = [e["malId"] for e in json.loads(MAL.read_text(encoding="utf-8"))["entries"]]
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"banners": {}, "missingCheckedAt": {}}
    banners = {int(k): v for k, v in old.get("banners", {}).items()}
    checked = {int(k): v for k, v in old.get("missingCheckedAt", {}).items()}
    now = time.time()
    force = "--force" in sys.argv
    todo = [i for i in ids if force or (i not in banners and now - checked.get(i, 0) > RETRY_DAYS * 86400)]
    if not todo:
        print(f"AniList banners up to date ({len(banners)} known).")
        return False
    found = 0
    for k in range(0, len(todo), 50):
        chunk = todo[k:k + 50]
        got = ask(chunk)
        for i in chunk:
            if got.get(i):
                banners[i] = got[i]; checked.pop(i, None); found += 1
            else:
                checked[i] = int(now)
        time.sleep(0.8)  # AniList permite ~90 peticiones por minuto
    OUT.write_text(json.dumps({
        "banners": {str(k): v for k, v in sorted(banners.items())},
        "missingCheckedAt": {str(k): v for k, v in sorted(checked.items())},
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"AniList: asked {len(todo)}, {found} new banners ({len(banners)} total).")
    return True


if __name__ == "__main__":
    main()
