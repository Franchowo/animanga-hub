"""Estadísticas del "wrapped" de cada año (Past Years). Única fuente de verdad: la usan el editor
(vista en vivo), el cierre automático del 1 de enero y la página pública (lee el año congelado).

Uso:  python tools/year_stats.py 2026            -> muestra las estadísticas en vivo
      python tools/year_stats.py 2026 --freeze   -> congela el año en data/years/2026.json
      python tools/year_stats.py 2025 --freeze --as-of 2026-01-01
                                                  -> congela un año pasado con Main Stats reconstruidas
                                                     a esa fecha (completados, medias, episodios, capítulos)

Cada wrapped trata de un año: el de 2025 (My 2025 frente a 2024, Seasonals 2025, Top 10 y
completados de 2025) y se cierra el 1 de enero de 2026. Main Stats y los dos Top 5 se toman al cierre.

Reglas (acordadas con Franchowo):
- "Visto en el año" = fecha de finalización en MAL entre el 1 de enero y el 31 de diciembre.
- Top 5 géneros: los 5 con mejor nota media entre los que suman al menos el 5 % de tus animes puntuados,
  contando todo tu historial hasta el final de ese año. Top 5 estudios: igual, con un mínimo de 15 animes.
- Seasonals: estrenados en ese año (por mes de estreno: Winter ene-mar, Spring abr-jun, Summer jul-sep,
  Fall oct-dic) y vistos ese mismo año.
- Top 10: tu orden manual; lo que falte se rellena por nota (y nota de MAL para desempatar).
"""
import datetime as dt
import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAL = ROOT / "data" / "mal.json"
YEARS = ROOT / "data" / "years"
INDEX = YEARS / "index.json"
FIRST_LIVE_YEAR = 2024          # 2024 en adelante se generan desde tus datos
USER = "Franchowo"
GENRE_MIN_SHARE = 0.05
STUDIO_MIN = 15
SEASONS = ["Winter", "Spring", "Summer", "Fall"]


def year_file(year):
    return YEARS / f"{year}.json"


def load_year(year):
    p = year_file(year)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"year": year, "picks": {}}


def save_year(data):
    YEARS.mkdir(parents=True, exist_ok=True)
    year_file(data["year"]).write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    rebuild_index()


def rebuild_index():
    years = []
    for p in sorted(YEARS.glob("[0-9][0-9][0-9][0-9].json"), reverse=True):
        d = json.loads(p.read_text(encoding="utf-8"))
        st = d.get("stats") or {}
        years.append({
            "year": d["year"],
            "published": bool(d.get("frozen")),
            "static": bool(d.get("static")),
            "count": st.get("total"),
            "mean": st.get("yearMean"),
            "covers": [c["cover"] for c in (st.get("top10Items") or st.get("completed") or [])[:6]],
        })
    INDEX.write_text(json.dumps({"years": years}, ensure_ascii=False, indent=1), encoding="utf-8")


def ranked(items):
    return sorted(items, key=lambda e: (-(e.get("score") or 0), -(e.get("malScore") or 0), str(e["title"]).lower()))


def mean(xs):
    return round(sum(xs) / len(xs), 2) if xs else 0


def best_by_mean(groups, minimum):
    rows = [{"name": k, "count": len(v), "mean": mean(v)} for k, v in groups.items() if len(v) >= minimum]
    return sorted(rows, key=lambda r: (-r["mean"], -r["count"]))[:5]


def card(e):
    return {"malId": e["malId"], "title": e["title"], "cover": e.get("cover"), "score": e.get("score") or 0}


def compute(year, mal=None, picks=None, totals=None, as_of=None):
    mal = mal or json.loads(MAL.read_text(encoding="utf-8"))
    picks = picks or {}
    entries = mal["entries"]
    by_id = {e["malId"]: e for e in entries}
    fin = lambda e, y: (e.get("finished") or "").startswith(f"{y}-")

    done = [e for e in entries if fin(e, year)]
    prev = [e for e in entries if fin(e, year - 1)]
    months = lambda lst: [sum(1 for e in lst if e["finished"][5:7] == f"{m:02d}") for m in range(1, 13)]

    # Géneros y estudios: todo el historial hasta el 31 de diciembre de ese año
    upto = [e for e in entries if e.get("score") and (e.get("finished") or "0000") <= f"{year}-12-31"]
    g, s = defaultdict(list), defaultdict(list)
    for e in upto:
        for x in e.get("genres") or []:
            g[x].append(e["score"])
        for x in e.get("studios") or []:
            s[x].append(e["score"])

    # Seasonals (el destacado lo decide apply_picks)
    seasonals = {}
    for i, name in enumerate(SEASONS):
        lst = [e for e in done if (e.get("aired") or "").startswith(f"{year}-") and (int(e["aired"][5:7]) - 1) // 3 == i]
        seasonals[name] = {"count": len(lst), "featured": None, "options": [card(x) for x in ranked(lst)]}

    total, prev_total = len(done), len(prev)
    scored = [e["score"] for e in done if e.get("score")]
    stats = {
        "year": year,
        "asOf": as_of or dt.date.today().isoformat(),
        "anime": totals["anime"] if totals else mal.get("totals", {}),
        "manga": totals["manga"] if totals else mal.get("manga", {}),
        "months": months(done),
        "prevMonths": months(prev),
        "total": total,
        "prevTotal": prev_total,
        "change": round((total - prev_total) / prev_total * 100, 2) if prev_total else None,
        "yearMean": mean(scored),
        "genres": best_by_mean(g, max(1, len(upto) * GENRE_MIN_SHARE)),
        "studios": best_by_mean(s, STUDIO_MIN),
        "seasonals": seasonals,
        "completed": [card(e) for e in ranked(done)],
    }
    return apply_picks(stats, picks)


def apply_picks(stats, picks):
    """Aplica tus elecciones (orden del Top 10, destacado de cada temporada) sin recalcular el resto.
    Sirve también para años ya cerrados: sus cifras no cambian."""
    picks = picks or {}
    completed = stats["completed"]              # ya ordenados por nota
    by_id = {c["malId"]: c for c in completed}
    order = [i for i in picks.get("top10", []) if i in by_id]
    for c in completed:
        if len(order) >= 10:
            break
        if c["malId"] not in order:
            order.append(c["malId"])
    stats["top10"] = order[:10]
    stats["top10Items"] = [by_id[i] for i in stats["top10"]]
    for name, s in stats["seasonals"].items():
        opts = {o["malId"]: o for o in s["options"]}
        pick = (picks.get("seasonals") or {}).get(name)
        s["featured"] = opts.get(pick) or (s["options"][0] if s["options"] else None)
    return stats


def live(year):
    data = load_year(year)
    if data.get("frozen") and data.get("stats"):
        return data
    data["stats"] = compute(year, picks=data.get("picks"))
    return data


def totals_at(as_of):
    """Main Stats tal y como estaban en la fecha as_of (AAAA-MM-DD), reconstruidas desde tus listas de MAL.
    Cuenta cada entrada por su fecha de finalización (o de inicio si no la tiene); las que no tienen
    ninguna fecha se consideran antiguas. Los episodios/capítulos de lo que estaba a medias son los de hoy."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from sync_mal import fetch_all, iso_date, COMPLETED

    def before(e):
        d = iso_date(e.get("finish_date_string")) or iso_date(e.get("start_date_string"))
        return d is None or d < as_of

    def summary(raw, count_key, label):
        old = [e for e in raw if before(e)]
        scored = [e["score"] for e in old if e.get("score")]
        return {
            "completed": sum(1 for e in old if e.get("status") == COMPLETED),
            "mean": mean(scored),
            label: sum(e.get(count_key) or 0 for e in old),
        }

    anime = summary(fetch_all(USER), "num_watched_episodes", "episodes")
    manga = summary(fetch_all(USER, "manga"), "num_read_chapters", "chapters")
    return {"anime": anime, "manga": manga}


def freeze(year, as_of=None):
    data = load_year(year)
    totals = totals_at(as_of) if as_of else None
    data["stats"] = compute(year, picks=data.get("picks"), totals=totals, as_of=as_of)
    data["frozen"] = True
    data["frozenAt"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    save_year(data)
    return data


def auto_close(today=None):
    """Congela el año anterior si aún no lo está (desde 2026; 2025 es estático)."""
    today = today or dt.date.today()
    y = today.year - 1
    if y < FIRST_LIVE_YEAR or load_year(y).get("frozen"):
        return None
    freeze(y)
    return y


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    y = int(sys.argv[1]) if len(sys.argv) > 1 else dt.date.today().year
    if "--freeze" in sys.argv:
        a = sys.argv.index("--as-of") + 1 if "--as-of" in sys.argv else None
        freeze(y, as_of=sys.argv[a] if a else None)
        print(f"Froze {y}.")
    else:
        st = live(y)["stats"]
        print(json.dumps({k: v for k, v in st.items() if k not in ("completed", "seasonals", "top10Items")}, ensure_ascii=False, indent=1))
        print({k: (v["count"], v["featured"] and v["featured"]["title"]) for k, v in st["seasonals"].items()})
