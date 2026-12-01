"""
Build a benchmark dataset for HYROX Performance Lab from real race results.

Uses the open-source pyrox-client (MIT, https://pypi.org/project/pyrox-client/), which serves
public HYROX results. Independent project, not affiliated with HYROX.

    pip install pyrox-client pandas
    python scripts/pyrox_benchmarks.py --season 8 --races madrid barcelona valencia --out benchmarks.json

Then in the app: Benchmarks -> Import benchmark JSON.

The script writes medians (P50) plus P25/P75 for every run, station, Roxzone and total, per
division and (optionally) per age group. Check the column names printed by --inspect against your
pyrox-client version; adjust COLUMN_MAP if the library renames them.
"""
import argparse
import json
from datetime import date

import pyrox  # type: ignore

STATIONS = ["skierg", "sledPush", "sledPull", "burpeeBroadJump", "row", "farmersCarry", "sandbagLunges", "wallBalls"]

# app metric -> pyrox column (minutes). Verify with --inspect.
COLUMN_MAP = {
    **{f"run{i}": f"run{i}_time" for i in range(1, 9)},
    "skierg": "skiErg_time",
    "sledPush": "sledPush_time",
    "sledPull": "sledPull_time",
    "burpeeBroadJump": "burpeeBroadJump_time",
    "row": "rowErg_time",
    "farmersCarry": "farmersCarry_time",
    "sandbagLunges": "sandbagLunges_time",
    "wallBalls": "wallBalls_time",
    "roxzone": "roxzone_time",
    "total": "total_time",
}

# (gender, division) as used by pyrox -> app division id
DIVISIONS = {
    ("male", "open"): "menOpen",
    ("female", "open"): "womenOpen",
    ("male", "pro"): "menPro",
    ("female", "pro"): "womenPro",
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--season", type=int, required=True)
    ap.add_argument("--races", nargs="+", required=True, help="race locations, e.g. madrid barcelona")
    ap.add_argument("--age-groups", action="store_true", help="also write per-age-group entries")
    ap.add_argument("--inspect", action="store_true", help="print columns of the first race and exit")
    ap.add_argument("--out", default="benchmarks.json")
    args = ap.parse_args()

    client = pyrox.PyroxClient()
    source_id = f"pyrox-s{args.season}-{'-'.join(args.races)}"
    entries = []
    n_total = 0
    for (gender, division), div_id in DIVISIONS.items():
        frames = []
        for loc in args.races:
            try:
                df = client.get_race(season=args.season, location=loc, gender=gender, division=division)
            except Exception as e:  # noqa: BLE001
                print(f"skip {loc} {gender} {division}: {e}")
                continue
            if args.inspect:
                print(list(df.columns))
                return
            frames.append(df)
        if not frames:
            continue
        import pandas as pd  # type: ignore

        df = pd.concat(frames, ignore_index=True)
        n_total += len(df)
        groups = [(None, df)]
        if args.age_groups and "age_group" in df.columns:
            groups += list(df.groupby("age_group"))
        for age, g in groups:
            for metric, col in COLUMN_MAP.items():
                if col not in g.columns:
                    continue
                s = g[col].dropna()
                s = s[s > 0]
                if len(s) < 20:
                    continue
                for p in (25, 50, 75):
                    entries.append({
                        "sourceId": source_id,
                        "divisionId": div_id,
                        "ageGroup": None if age is None else str(age),
                        "metric": metric,
                        "valueSec": round(float(s.quantile(p / 100)) * 60, 1),
                        "statistic": "percentile" if p != 50 else "median",
                        "percentile": p,
                        "label": f"pyrox S{args.season} P{p} (n={len(s)})",
                    })

    out = {
        "sources": [{
            "id": source_id,
            "name": f"pyrox-client results, season {args.season}: {', '.join(args.races)}",
            "kind": "third-party",
            "url": "https://pypi.org/project/pyrox-client/",
            "retrieved": date.today().isoformat(),
            "sampleSize": f"{n_total} results",
            "season": f"Season {args.season}",
            "notes": "Computed with scripts/pyrox_benchmarks.py from public HYROX results via pyrox-client.",
        }],
        "entries": entries,
    }
    with open(args.out, "w") as f:
        json.dump(out, f, indent=2)
    print(f"wrote {len(entries)} entries from {n_total} results to {args.out}")


if __name__ == "__main__":
    main()
