"""Compare GPS laps (from slopes_import.py) with the game's run and lift lines.

    python3 tools/likeness/track_check.py ~/SkiScrapeX-runs/_tracks/tracks.json ~/SkiScrapeX-runs/_tracks/world.json

world.json comes from game/tests/dumpWorldForLikeness.test.ts. Prints, for
each line run: how many laps follow it, how far the laps sit from the line
(median offset, the shift a fit would make, and the spread between laps), and
the speeds ridden on it. With --png it also draws the laps over the run map;
that picture shows personal tracks, so keep it beside the tracks, not in the
repository or shared folders.

How a lap is measured: the run is cut into stations every 10 m. At each
station the lap's crossing of the run's normal (within 60 m, heading the same
way within 55 degrees) gives a signed offset, unless another run's line is
closer to that crossing (then the lap was on the neighbour). A lap counts when
it crosses at least 40% of the stations. A station's fitted offset is the
median of at least three laps.
"""

from __future__ import annotations

import argparse
import json
import sys
import warnings
from pathlib import Path

import numpy as np

STEP = 10.0
CORRIDOR = 60.0
MIN_LAPS = 3
MIN_COVER = 0.4
SAME_WAY = np.cos(np.radians(55))

warnings.filterwarnings("ignore", category=RuntimeWarning)  # all-NaN stations are expected


def nearest(P: np.ndarray, line: np.ndarray) -> np.ndarray:
    """Distance from each point of P to the polyline."""
    A, B = line[:-1], line[1:]
    AB = B - A
    L2 = np.maximum((AB**2).sum(1), 1e-9)
    t = np.clip(((P[:, None, :] - A[None]) * AB[None]).sum(2) / L2[None], 0, 1)
    C = A[None] + t[..., None] * AB[None]
    return np.sqrt(((P[:, None, :] - C) ** 2).sum(2)).min(1)


def resample(line: np.ndarray, step: float = STEP) -> np.ndarray:
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    t = np.linspace(0, s[-1], max(2, int(s[-1] / step) + 1))
    return np.c_[np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])]


def crossings(S, T, N, P) -> np.ndarray:
    """Signed offset where lap P crosses each station's normal (nan when it doesn't)."""
    A, D = P[:-1], np.diff(P, axis=0)
    Dn = D / (np.linalg.norm(D, axis=1)[:, None] + 1e-9)
    out = np.full(len(S), np.nan)
    for i in range(len(S)):
        den = -N[i, 0] * D[:, 1] + N[i, 1] * D[:, 0]
        ok = np.abs(den) > 1e-9
        safe = np.where(ok, den, 1)
        rx, rz = A[:, 0] - S[i, 0], A[:, 1] - S[i, 1]
        t = (-rx * D[:, 1] + rz * D[:, 0]) / safe
        u = (N[i, 0] * rz - N[i, 1] * rx) / safe
        m = ok & (u >= 0) & (u <= 1) & (np.abs(t) <= CORRIDOR) & (Dn @ T[i] > SAME_WAY)
        if m.any():
            out[i] = t[m][np.argmin(np.abs(t[m]))]
    return out


def check_run(name, line, laps, others):
    S = resample(line)
    T = np.gradient(S, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None] + 1e-9
    N = np.c_[-T[:, 1], T[:, 0]]
    lo, hi = S.min(0) - CORRIDOR, S.max(0) + CORRIDOR
    near = [L for n, L in others if n != name and ((L >= lo - 60) & (L <= hi + 60)).all(1).any()]
    rows = []
    for P in laps:
        if not ((P >= lo) & (P <= hi)).all(1).any():
            continue
        o = crossings(S, T, N, P)
        hit = np.where(np.isfinite(o))[0]
        if len(hit) and near:
            Q = S[hit] + o[hit, None] * N[hit]
            closer = np.min([nearest(Q, L) for L in near], axis=0) + 3 < np.abs(o[hit])
            o[hit[closer]] = np.nan
        if np.isfinite(o).mean() >= MIN_COVER:
            rows.append(o)
    if len(rows) < MIN_LAPS:
        return {"laps": len(rows)}
    O = np.array(rows)
    with np.errstate(all="ignore"):
        n = np.isfinite(O).sum(0)
        med = np.where(n >= MIN_LAPS, np.nanmedian(O, axis=0), np.nan)
        iqr = np.nanpercentile(O, 75, axis=0) - np.nanpercentile(O, 25, axis=0)
    good = np.isfinite(med)
    if not good.any():
        return {"laps": len(rows)}
    return {
        "laps": len(rows),
        "covered": float(good.mean()),
        "offset": float(np.median(np.abs(med[good]))),
        "max": float(np.max(np.abs(med[good]))),
        "spread": float(np.median(iqr[good])),
    }


def speeds(laps_v, runs):
    """km/h ridden on each run: points within 25 m of the run, closest run wins."""
    out: dict[str, list[float]] = {}
    count: dict[str, int] = {}
    for P, v in laps_v:
        D = np.full((len(P), len(runs)), 1e9)
        for j, (_, L) in enumerate(runs):
            m = ((P >= L.min(0) - 30) & (P <= L.max(0) + 30)).all(1)
            if m.any():
                D[m, j] = nearest(P[m], L)
        j = D.argmin(1)
        d = D[np.arange(len(P)), j]
        per: dict[str, list[float]] = {}
        for k in np.where(d < 25)[0]:
            per.setdefault(runs[j[k]][0], []).append(v[k] * 3.6)
        for name, vs in per.items():
            if len(vs) >= 10:
                out.setdefault(name, []).extend(vs)
                count[name] = count.get(name, 0) + 1
    return {n: (count[n], float(np.median(v)), float(np.percentile(v, 90))) for n, v in out.items()}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("tracks", type=Path)
    ap.add_argument("world", type=Path)
    ap.add_argument("--png", type=Path, help="draw laps over the run map (personal: keep it local)")
    args = ap.parse_args(argv)
    segs = json.loads(args.tracks.read_text())["segments"]
    world = json.loads(args.world.read_text())
    laps_v = [(np.array([p[:2] for p in s["points"]]), np.array([p[3] for p in s["points"]])) for s in segs if s["kind"] == "run"]
    laps = [P for P, _ in laps_v]
    lines = [(r["name"], np.asarray(p, float)) for r in world["runs"] if r["kind"] == "line" for p in r["parts"] if len(p) >= 2]

    print(f"{len(laps)} run laps, {sum(s['kind'] == 'lift' for s in segs)} lift rides\n")
    print("Lifts (GPS on a lift should sit on its line; this is the calibration):")
    for lift in world["lifts"]:
        L = np.asarray(lift["line"], float)
        offs = [np.median(nearest(np.array([p[:2] for p in s["points"]]), L)) for s in segs if s["kind"] == "lift"]
        offs = [o for o in offs if o < 40]
        if offs:
            print(f"  {lift['name']:16s} {len(offs):4d} rides, median offset {np.median(offs):4.1f} m")

    print("\nRuns with at least three laps (offset = how far the laps sit from our line):")
    print(f"  {'run':24s} {'part':>4s} {'laps':>4s} {'cover':>6s} {'offset':>7s} {'max':>5s} {'spread':>7s}")
    for r in world["runs"]:
        if r["kind"] != "line":
            continue
        for i, part in enumerate(r["parts"]):
            L = np.asarray(part, float)
            if len(L) < 2 or np.linalg.norm(np.diff(L, axis=0), axis=1).sum() < 100:
                continue
            res = check_run(r["name"], L, laps, lines)
            if "offset" in res:
                print(f"  {r['name']:24s} {i:4d} {res['laps']:4d} {res['covered']:6.0%} {res['offset']:6.1f}m {res['max']:4.0f}m {res['spread']:6.1f}m")

    print("\nSpeeds ridden (runs with five or more laps):")
    for name, (n, med, p90) in sorted(speeds(laps_v, lines).items(), key=lambda kv: -kv[1][0]):
        if n >= 5:
            print(f"  {name:24s} {n:4d} laps  median {med:5.1f} km/h  p90 {p90:5.1f} km/h")

    if args.png:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        fig, ax = plt.subplots(figsize=(16, 13), dpi=100)
        for P in laps:
            ax.plot(P[:, 0], P[:, 1], color="#00a0e0", lw=0.5, alpha=0.4)
        for _, L in lines:
            ax.plot(L[:, 0], L[:, 1], color="k", lw=1.2)
        ax.set_aspect("equal")
        ax.invert_yaxis()
        fig.savefig(args.png)
    return 0


if __name__ == "__main__":
    sys.exit(main())
