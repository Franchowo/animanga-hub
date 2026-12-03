"""Descarga los últimos vídeos del canal de YouTube (feed público, sin clave de API) a data/youtube.json.

Uso:  python tools/sync_youtube.py [--force]
El feed de YouTube trae los 15 vídeos más recientes. Los Shorts se marcan aparte.
Solo reescribe el archivo si hay vídeos nuevos o cambian títulos; las visitas se refrescan una vez al día.
"""
import json
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

CHANNEL_ID = "UCclgueeRTT9T7CJLHcKTwSw"
HANDLE = "kawaiipatata"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "youtube.json"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AnimangaHub/1.0"
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015", "m": "http://search.yahoo.com/mrss/"}


def get(url, method="GET"):
    req = urllib.request.Request(url, headers={"User-Agent": UA}, method=method)
    return urllib.request.urlopen(req, timeout=30)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **kw):
        return None


def is_short(video_id):
    """Un Short responde 200 en /shorts/ID; un vídeo normal redirige a /watch."""
    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(f"https://www.youtube.com/shorts/{video_id}", headers={"User-Agent": UA}, method="HEAD")
    try:
        return opener.open(req, timeout=20).status == 200
    except urllib.error.HTTPError:
        return False
    except Exception:
        return None


def main():
    with get(f"https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}") as r:
        root = ET.fromstring(r.read())
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    known = {v["id"]: v for v in old.get("videos", [])}

    videos = []
    for e in root.findall("a:entry", NS):
        vid = e.find("yt:videoId", NS).text
        group = e.find("m:group", NS)
        stats = group.find("m:community/m:statistics", NS)
        desc = (group.findtext("m:description", default="", namespaces=NS) or "").strip()
        short = known[vid]["short"] if vid in known and known[vid].get("short") is not None else is_short(vid)
        videos.append({
            "id": vid,
            "title": e.findtext("a:title", namespaces=NS),
            "published": e.findtext("a:published", namespaces=NS),
            "views": int(stats.get("views")) if stats is not None and stats.get("views") else None,
            "description": desc.split("\n")[0][:200],
            "short": short,
        })

    data = {
        "channel": {"id": CHANNEL_ID, "handle": HANDLE, "title": root.findtext("a:title", namespaces=NS),
                    "url": f"https://www.youtube.com/@{HANDLE}"},
        "syncedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "videos": videos,
    }

    if old and "--force" not in sys.argv:
        same = lambda vs: [{k: v for k, v in x.items() if k != "views"} for x in vs]
        try:
            age_h = (time.time() - time.mktime(time.strptime(old["syncedAt"][:19], "%Y-%m-%dT%H:%M:%S"))) / 3600
        except (KeyError, ValueError):
            age_h = 999
        if same(old.get("videos", [])) == same(videos) and age_h < 24:
            print(f"No new videos ({len(videos)} in feed); nothing written.")
            return False

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    shorts = sum(1 for v in videos if v["short"])
    print(f"{len(videos)} videos ({shorts} Shorts) -> {OUT}")
    return True


if __name__ == "__main__":
    main()
