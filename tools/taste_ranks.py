"""Ranking de géneros y estudios por nota media, con su historial de cambios (data/rankings.json).

Uso:  python tools/taste_ranks.py             -> compara data/mal.json con la última foto y apunta los cambios
      python tools/taste_ranks.py --rebuild   -> rehace el historial con las versiones de mal.json guardadas en git

Lo llama sync_mal.py en cada sincronización (GitHub y editor). Si no cambia nada, no escribe nada.

Reglas (acordadas con Franchowo):
- Nota media de tus animes puntuados; los que no tienen nota no cuentan en la media.
- Estudios: solo los que suman al menos 5 animes puntuados. Géneros: todos.
- Empates: primero el que tiene más animes puntuados, luego por nombre.

rankings.json guarda la foto de tu lista ("snapshot") junto al resultado: los cambios se deducen de
ella, no de quién sincronizó. Va en una sola línea a propósito: si git tuviera que juntar dos
versiones, elige una entera en vez de mezclarlas.
"""
import json
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAL = ROOT / "data" / "mal.json"
OUT = ROOT / "data" / "rankings.json"
BOARDS = {"genres": 1, "studios": 5}   # mínimo de animes puntuados para entrar
KEEP_UPDATES = 40
BASELINE = "1c16303"                   # primera versión de mal.json con las etiquetas completas


def snapshot(mal):
    return {str(e["malId"]): {"t": e["title"], "s": e.get("score") or 0, "f": e.get("finished"),
                              "genres": e.get("genres") or [], "studios": e.get("studios") or []}
            for e in mal["entries"]}


def table(snap, board):
    """Ranking ordenado: {nombre: {rank, mean, scored, count}}."""
    count, scores = defaultdict(int), defaultdict(list)
    for e in snap.values():
        for name in set(e[board]):
            count[name] += 1
            if e["s"]:
                scores[name].append(e["s"])
    rows = [(name, sum(v) / len(v), len(v)) for name, v in scores.items() if len(v) >= BOARDS[board]]
    rows.sort(key=lambda r: (-r[1], -r[2], r[0].lower()))
    return {n: {"rank": i, "mean": round(m, 4), "scored": k, "count": count[n]} for i, (n, m, k) in enumerate(rows, 1)}


def changed_ids(old, new):
    """Animes que cambian algo del ranking, en el orden en que los terminaste."""
    key = lambda e: e and (e["s"], sorted(e["genres"]), sorted(e["studios"]))
    ids = [i for i in {**old, **new} if key(old.get(i)) != key(new.get(i))]
    return sorted(ids, key=lambda i: ((new.get(i) or old[i])["f"] or "", int(i)))


def describe(i, a, b):
    kind = ("added" if not a else "removed" if not b else "scored" if not a["s"] and b["s"]
            else "unscored" if a["s"] and not b["s"] else "rescored" if a["s"] != b["s"] else "retagged")
    return {"malId": int(i), "title": (b or a)["t"], "kind": kind,
            "score": b["s"] if b else 0, "was": a["s"] if a else 0}


def seed(snap, board):
    """Sin historial previo: el último cambio de cada grupo es el último anime puntuado que terminaste."""
    last = {}
    for name in table(snap, board):
        mine = {i: e for i, e in snap.items() if name in e[board] and e["s"]}
        i = max(mine, key=lambda i: (mine[i]["f"] or "", int(i)))
        if not mine[i]["f"]:
            continue
        rest = [e["s"] for j, e in mine.items() if j != i]
        last[name] = {**describe(i, None, mine[i]), "date": mine[i]["f"],
                      "from": round(sum(rest) / len(rest), 4) if rest else None,
                      "to": round((sum(rest) + mine[i]["s"]) / (len(rest) + 1), 4)}
    return last


def start(snap, when):
    return {"since": when, "snapshot": snap,
            **{b: {"last": seed(snap, b), "updates": []} for b in BOARDS}}


def advance(state, new, when):
    """Aplica los cambios uno a uno, para saber qué hizo cada anime, y apunta el resultado conjunto."""
    old = state["snapshot"]
    ids = changed_ids(old, new)
    for board in BOARDS:
        first = prev = table(old, board)
        cur, hits = dict(old), []
        last = state[board]["last"]
        for i in ids:
            if i in new:
                cur[i] = new[i]
            else:
                cur.pop(i)
            now = table(cur, board)
            info = describe(i, old.get(i), new.get(i))
            touched = set((old.get(i) or new[i])[board]) | set((new.get(i) or old[i])[board])
            stat = lambda t, n: n in t and (t[n]["mean"], t[n]["scored"])
            hit = [n for n in touched if stat(prev, n) != stat(now, n)]
            for n in hit:
                if n in now:
                    last[n] = {**info, "date": when[:10], "from": prev[n]["mean"] if n in prev else None, "to": now[n]["mean"]}
            if hit:
                hits.append(info)
            prev = now
        if not hits:
            continue
        # Todos los que cambian de media o de puesto, también los adelantados sin que cambie su nota
        changes = {}
        for n in {**first, **prev}:
            a, b = first.get(n), prev.get(n)
            if not a or not b or (a["rank"], a["mean"], a["scored"]) != (b["rank"], b["mean"], b["scored"]):
                changes[n] = {"rank": [a and a["rank"], b and b["rank"]], "mean": [a and a["mean"], b and b["mean"]]}
        state[board]["updates"] = ([{"date": when, "anime": hits, "changes": changes}] + state[board]["updates"])[:KEEP_UPDATES]
    state["snapshot"] = new


def finish(state):
    for board in BOARDS:
        rows = table(state["snapshot"], board)
        last = state[board]["last"]
        state[board]["last"] = {n: v for n, v in last.items() if n in rows}
        state[board]["rows"] = [{"name": n, **r} for n, r in rows.items()]
        state[board]["min"] = BOARDS[board]
    return state


def write(state):
    OUT.write_text(json.dumps(finish(state), ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")


def update(now=None):
    new = snapshot(json.loads(MAL.read_text(encoding="utf-8")))
    when = now or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    try:
        state = json.loads(OUT.read_text(encoding="utf-8"))
        state["snapshot"], state["genres"]["last"], state["studios"]["last"]
    except (OSError, ValueError, KeyError, TypeError):   # no existe o está dañado: se empieza de nuevo
        write(start(new, when))
        return True
    if state["snapshot"] == new:
        return False
    advance(state, new, when)
    write(state)
    return True


def rebuild():
    git = lambda *a: subprocess.run(["git", *a], cwd=ROOT, capture_output=True, check=True).stdout.decode("utf-8")
    log = git("log", "--reverse", "--format=%h %cd", "--date=format-local:%Y-%m-%dT%H:%M:%SZ", f"{BASELINE}^..HEAD", "--", "data/mal.json")
    state = None
    for line in log.splitlines():
        commit, when = line.split()
        snap = snapshot(json.loads(git("show", f"{commit}:data/mal.json")))
        if state is None:
            state = start(snap, when)
        else:
            advance(state, snap, when)
    write(state)
    update()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--rebuild" in sys.argv:
        rebuild()
        print("History rebuilt.")
    else:
        print("Rankings updated." if update() else "No changes in the rankings.")
