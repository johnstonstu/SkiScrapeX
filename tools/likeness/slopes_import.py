"""Turn Slopes recordings into anonymous run and lift tracks in the game frame.

Reads `.slopes` files (zip archives holding GPS.csv and Metadata.xml) or
`.gpx` files, keeps only the points inside the Apex terrain crop, drops every
timestamp and date, and writes one JSON file of segments:

    {"segments": [{"kind": "run" | "lift", "points": [[x, z, alt, speed], ...]}]}

x is metres east and z metres south of the crop origin (see tools/osm/README.md);
alt is the GPS altitude in metres above the vertical origin; speed is m/s.
Segments come out shuffled, so their order says nothing about when they were
ridden.

Raw recordings and this output are personal location data. They live outside
the repository (default: $SKISCRAPEX_RUNS_DIR/_tracks) and the script refuses
to write inside it. Only derived run geometry goes into the game code.

    python3 tools/likeness/slopes_import.py ~/Downloads/Slopes --out ~/SkiScrapeX-runs/_tracks/tracks.json
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import random
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime
from pathlib import Path

from pyproj import Transformer

REPO = Path(__file__).resolve().parents[2]

# The terrain crop (docs/terrain.md, game/public/data/terrain.json).
ORIGIN_E = 286882.5
ORIGIN_N = 5475437.5
ORIGIN_ALT = 1600.0
COLUMNS, ROWS, STEP = 644, 528, 5.0
MAX_X = (COLUMNS - 1) * STEP
MAX_Z = (ROWS - 1) * STEP

# GPS fixes worse than this are dropped (metres, horizontal accuracy).
MAX_HACC = 20.0
# A segment needs this many points left inside the crop to be kept.
MIN_POINTS = 12

TO_UTM = Transformer.from_crs("EPSG:4326", "EPSG:2955", always_xy=True)


def to_game(lat: float, lon: float) -> tuple[float, float]:
    e, n = TO_UTM.transform(lon, lat)
    return e - ORIGIN_E, ORIGIN_N - n


def inside(x: float, z: float) -> bool:
    return 0 <= x <= MAX_X and 0 <= z <= MAX_Z


def parse_time(text: str) -> float:
    return datetime.strptime(text, "%Y-%m-%d %H:%M:%S %z").timestamp()


def slopes_segments(path: Path) -> list[dict]:
    """Split one recording into its runs and lifts using Metadata.xml actions."""
    with zipfile.ZipFile(path) as zf:
        names = set(zf.namelist())
        meta = ET.fromstring(zf.read("Metadata.xml"))
        gps_name = "GPS.csv" if "GPS.csv" in names else "RawGPS.csv"
        rows = list(csv.reader(io.TextIOWrapper(zf.open(gps_name), encoding="utf-8")))
    fixes = []
    for r in rows:
        if len(r) < 6:
            continue
        t, lat, lon, alt, _course, speed = (float(v) for v in r[:6])
        hacc = float(r[6]) if len(r) > 6 else 0.0
        if hacc > MAX_HACC or hacc < 0:
            continue
        fixes.append((t, lat, lon, alt, max(speed, 0.0)))
    fixes.sort()
    segments = []
    for action in meta.iter("Action"):
        kind = action.get("type", "").lower()
        if kind not in ("run", "lift"):
            continue
        t0, t1 = parse_time(action.get("start")), parse_time(action.get("end"))
        seg = [f for f in fixes if t0 <= f[0] <= t1]
        segments.append(finish(kind, seg))
    return [s for s in segments if s]


def gpx_segments(path: Path) -> list[dict]:
    """A GPX file has no run/lift split: climbing stretches become lifts."""
    text = path.read_text(encoding="utf-8")
    pts = [(float(lat), float(lon), float(ele or 0)) for lat, lon, ele in re.findall(
        r'<trkpt[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>(?:\s*<ele>([-\d.]+)</ele>)?', text)]
    out, cur, climbing = [], [], None
    for i, (lat, lon, ele) in enumerate(pts):
        up = i > 0 and ele > pts[i - 1][2]
        if climbing is None:
            climbing = up
        if up != climbing and len(cur) > 5:
            out.append(finish("lift" if climbing else "run", cur))
            cur, climbing = [], up
        cur.append((0.0, lat, lon, ele, 0.0))
    if cur:
        out.append(finish("lift" if climbing else "run", cur))
    return [s for s in out if s]


def finish(kind: str, fixes: list[tuple]) -> dict | None:
    points = []
    for _t, lat, lon, alt, speed in fixes:
        x, z = to_game(lat, lon)
        if inside(x, z):
            points.append([round(x, 1), round(z, 1), round(alt - ORIGIN_ALT, 1), round(speed, 1)])
    if len(points) < MIN_POINTS:
        return None
    return {"kind": kind, "points": points}


def main(argv: list[str] | None = None) -> int:
    runs_dir = os.environ.get("SKISCRAPEX_RUNS_DIR", str(Path.home() / "SkiScrapeX-runs"))
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("source", type=Path, help="folder of .slopes / .gpx files, or one file")
    parser.add_argument("--out", type=Path, default=Path(runs_dir) / "_tracks" / "tracks.json")
    args = parser.parse_args(argv)

    out = args.out.expanduser().resolve()
    if out == REPO or REPO in out.parents:
        print(f"refusing to write personal tracks inside the repository: {out}", file=sys.stderr)
        return 2
    files = [args.source] if args.source.is_file() else sorted(
        p for p in args.source.expanduser().rglob("*") if p.suffix.lower() in (".slopes", ".zip", ".gpx"))
    segments, seen = [], set()
    for f in files:
        try:
            segs = gpx_segments(f) if f.suffix.lower() == ".gpx" else slopes_segments(f)
        except (zipfile.BadZipFile, KeyError, ET.ParseError, ValueError) as err:
            print(f"skipped {f.name}: {err}", file=sys.stderr)
            continue
        for s in segs:
            key = (s["kind"], tuple(s["points"][0][:2]), tuple(s["points"][-1][:2]), len(s["points"]))
            if key not in seen:  # the same recording exported twice
                seen.add(key)
                segments.append(s)
    random.Random(7).shuffle(segments)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"frame": "skiscrapex-apex", "segments": segments}))
    runs = sum(s["kind"] == "run" for s in segments)
    print(f"{len(files)} files -> {runs} runs, {len(segments) - runs} lifts -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
