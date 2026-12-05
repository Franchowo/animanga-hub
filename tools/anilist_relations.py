"""Relaciones entre animes (secuela, precuela, película, side story…) desde AniList -> data/relations.json.

All-Time Top las usa para agrupar cada franquicia en un solo puesto.
Por cada anime de tu lista guarda los ids de MAL con los que está relacionado (aunque no los hayas visto:
así S1 y S3 quedan unidas a través de S2). Solo pregunta por los animes que aún no conoce;
los que AniList no tiene se reintentan cada 30 días.
Uso: python tools/anilist_relations.py [--force]
"""
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAL = ROOT / "data" / "mal.json"
OUT = ROOT / "data" / "relations.json"
API = "https://graphql.anilist.co"
QUERY = ("query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){idMal "
         "relations{edges{relationType node{idMal type}}}}}}")
# Lo que cuenta como "la misma franquicia". Fuera: CHARACTER (crossovers), OTHER, ADAPTATION, SOURCE…
FRANCHISE = {"SEQUEL", "PREQUEL", "PARENT", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "SUMMARY", "COMPILATION"}
RETRY_DAYS = 30


def ask(ids):
    body = json.dumps({"query": QUERY, "variables": {"ids": ids}}).encode()
    req = urllib.request.Request(API, data=body, headers={
        "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "AnimangaHub/1.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                media = json.load(r)["data"]["Page"]["media"]
            break
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 2:
                raise
            time.sleep(int(e.headers.get("Retry-After") or 60))
    out = {}
    for m in media:
        if not m.get("idMal"):
            continue
        rel = {ed["node"]["idMal"] for ed in m["relations"]["edges"]
               if ed["relationType"] in FRANCHISE and ed["node"].get("type") == "ANIME" and ed["node"].get("idMal")}
        out.setdefault(m["idMal"], set()).update(rel)
    return out


def main():
    ids = [e["malId"] for e in json.loads(MAL.read_text(encoding="utf-8"))["entries"]]
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    rel = {int(k): v for k, v in old.get("relations", {}).items()}
    checked = {int(k): v for k, v in old.get("missingCheckedAt", {}).items()}
    now = time.time()
    force = "--force" in sys.argv
    todo = [i for i in ids if force or (i not in rel and now - checked.get(i, 0) > RETRY_DAYS * 86400)]
    if not todo:
        print(f"AniList relations up to date ({len(rel)} known).")
        return False
    for k in range(0, len(todo), 50):
        chunk = todo[k:k + 50]
        got = ask(chunk)
        for i in chunk:
            if i in got:
                rel[i] = sorted(got[i]); checked.pop(i, None)
            else:
                checked[i] = int(now)
        time.sleep(2)  # AniList permite ~30-90 peticiones por minuto
    OUT.write_text(json.dumps({
        "relations": {str(k): v for k, v in sorted(rel.items())},
        "missingCheckedAt": {str(k): v for k, v in sorted(checked.items())},
    }, ensure_ascii=False, separators=(",", ":")).replace('],"', '],\n"'), encoding="utf-8")
    print(f"AniList: asked {len(todo)} for relations ({len(rel)} known).")
    return True


if __name__ == "__main__":
    main()
