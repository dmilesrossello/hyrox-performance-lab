# HYROX Performance Lab

**Understand your fitness. Predict your race. Find your next level.**

A HYROX race calculator and performance prediction engine. Enter fitness test results, and the app
predicts every run, station and Roxzone segment, models how fatigue builds through the race, and
shows where training time pays off most.

Live app: https://dmilesrossello.github.io/hyrox-performance-lab/

## Features

- **Profiles and team**: one profile per athlete (Danny and Diego to start), each with their own tests,
  races, plans and settings, plus a doubles team (D-Molition) whose prediction combines both partners:
  runs at the slower partner's pace, stations split by who is faster, with a suggested work split you can
  override.
- **Four sections**: Race (summary, race plan, likely range), Train (log, target, where to gain,
  scenarios), Progress (over time, accuracy) and Method (white paper, benchmarks, system map, data and
  settings), with a profile switcher in the top bar and a bottom tab bar on phones.
- **Race summary**: one big predicted finish with its likely range and target, a strip showing how the
  race time is spent, and the next three moves: biggest gain, prediction confidence and progress.
- **Watch files (FIT)**: upload a .fit activity from Garmin, COROS, Polar, Suunto or Wahoo. The browser
  decodes it, labels laps (runs, stations in race order), and measures aerobic decoupling, cardiac drift,
  run fade and run-after-station slowdown. Saving turns it into tests that feed the fatigue model.
- **Race calculator**: all 8 runs and 8 stations in race order. Every segment is editable: base pace or
  time, load, distance or reps, breaks, rest, fatigue adjustment, pace deterioration and manual override.
  Totals, average pace, average station time and the run/station/Roxzone split update instantly.
- **Control panel**: global, running and station fatigue sliders, personal fatigue sensitivity, recovery,
  rest periods, pacing pattern, and what-if sliders for running pace, every station and Roxzone, with the
  difference vs a baseline shown live.
- **Testing**: running time trials, 8 x 1 km intervals, hybrid runs, station tests, multi-stage benchmark
  workout (5 stages recommended), custom tests, and a race and simulation log. Each record has date,
  result, weight, distance or reps, rest, fresh or fatigued, heart rate and notes.
- **Erg import**: upload a Concept2 Logbook CSV (or any CSV with date, time and distance) to turn SkiErg
  and Row pieces into station tests.
- **Prediction engine**: Riegel running model, endurance factor, station scaling, personal fatigue from
  hybrid data, race calibration and Monte Carlo uncertainty. It gives optimistic, realistic and
  conservative times, a confidence range and a 16-segment breakdown. See [docs/METHODOLOGY.md](docs/METHODOLOGY.md).
- **Venue Roxzone**: set Roxzone metres per station for each event. HYROX Spain 26/27 events are included
  (Tenerife, Valencia, Barcelona, Bilbao, Madrid, Málaga). Save your measurements and import or export
  venue JSON.
- **Scenarios**: saved race plans with side-by-side comparison, deltas in seconds and %, and biggest
  differences.
- **Analytics**: race breakdown, fatigue-based weaknesses, running decay and fatigue state, scenario
  comparison, improvement opportunities (saving per minute including knock-on), and progression.
- **Target calculator**: required pace, station and Roxzone times, gap, seven strategies and
  running vs station combinations, all solved through the fatigue model.
- **Benchmarks**: sourced data only, labelled official, third-party, scientific or estimated. Import more
  with `scripts/pyrox_benchmarks.py`.
- **System map**: an interactive diagram of how every part connects (Method → System map), defined in
  `src/architecture/graph.ts` and exported to [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) with `npm run diagram`.
- **Data**: everything persists in the browser. You can edit and delete records, export JSON or CSV, and
  import a backup.

## Tech stack

React 19, TypeScript (strict), Vite, Recharts, Vitest. The calculation engine (`src/engine/`) is pure
TypeScript with no UI code. Storage sits behind a `DataRepository` interface (`src/storage/`), so a cloud
backend with authentication can replace localStorage later without changing the engine or views.

```
src/engine/     race model, fatigue, prediction, targets, analytics, benchmarks, venues, erg import (+ tests)
src/storage/    schema, migrations, localStorage repository, JSON/CSV export (+ tests)
src/state/      React store: live evaluation and prediction
src/views/      Calculator, Testing, Prediction, Scenarios, Analytics, Target, Benchmarks, Data & Model
```

## Working with several agents

Several agents can build features in parallel, one branch and PR each. Rules for agents: [AGENTS.md](AGENTS.md).
How to run them: [docs/PARALLEL_AGENTS.md](docs/PARALLEL_AGENTS.md).

## Run locally

```bash
npm ci
npm run dev        # http://localhost:5173/hyrox-performance-lab/
npm test           # engine + storage tests
npm run build      # type-check + production build to dist/
```

## Deploy

Every push to `main` runs the tests, builds, and deploys to GitHub Pages
(`.github/workflows/deploy.yml`). One-time setup: **Settings → Pages → Source: GitHub Actions**.
Pull requests run the tests and build without deploying. For another host, build with
`VITE_BASE=/ npm run build` and serve `dist/`.

No API keys or secrets are used.

## Known limitations

- Fatigue coefficients are transparent, hand-tuned assumptions, not fitted to a large dataset. Hybrid
  tests, benchmark workouts and logged races personalise them.
- Public per-station split benchmarks could not be retrieved for this build, so station weaknesses are
  measured by fatigue cost until a split dataset is imported.
- No official Roxzone distances exist for any venue. Spanish venues use a generic estimate until you
  enter measured metres.
- Mixed Doubles loads are a placeholder (Men's Open), and the Doubles station-time factor (0.6) is an
  assumption.
- Data is stored per browser. Export a JSON backup to move devices.
- FIT files are decoded in the browser (laps, 1 Hz records, session). TCX is not supported yet.
- The doubles prediction is a model of two individuals, not fitted to doubles race data.
