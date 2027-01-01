"""Volumen de las OST del historial. Uso: python tools/yt_loudness.py
Rellena el que falte en data/history.json: desde el editor web no se puede leer de YouTube."""
import json
import re
import urllib.request
from pathlib import Path

HISTORY = Path(__file__).resolve().parent.parent / "data" / "history.json"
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


def main():
    hist = json.loads(HISTORY.read_text(encoding="utf-8"))
    changed = 0
    for e in hist.get("entries", []):
        ost = e.get("ost")
        if isinstance(ost, dict) and ost.get("youtube") and ost.get("loudness") is None:
            loud = yt_loudness(ost["youtube"])
            if loud is not None:
                ost["loudness"] = loud
                changed += 1
    if changed:
        HISTORY.write_text(json.dumps(hist, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"OST loudness added: {changed}")


if __name__ == "__main__":
    main()
