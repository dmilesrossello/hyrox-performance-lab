# Prediction methodology

> The in-app **White paper** (Insights → White paper, source `src/whitepaper/`) is the athlete-facing version of this page and shows each athlete's live numbers. Keep both in step (see `CLAUDE.md`).

HYROX Performance Lab predicts a race from timed training samples. This page explains every step
and labels what is evidence, what is a standard formula, and what is a model assumption.

All code lives in `src/engine/` and has no UI dependencies.

## 1. Race structure

8 x 1 km runs alternating with 8 stations, in rulebook order (SkiErg 1,000 m, Sled Push 50 m,
Sled Pull 50 m, Burpee Broad Jumps 80 m, Row 1,000 m, Farmers Carry 200 m, Sandbag Lunges 100 m,
Wall Balls 100 reps), plus the Roxzone. Loads per division come from the HYROX 25/26 Singles and
Doubles rulebooks (`src/engine/standards.ts`). Each value has a verification flag: read verbatim,
confirmed by a secondary publication, or an unverified placeholder (Mixed Doubles loads). Standards
are copied into every plan so they can be edited if the rules change.

## 2. Fresh running pace (standard formula)

Running time trials are **not** converted one-to-one. Times are fitted with the Riegel power law
`T = a * d^b` (Riegel 1981). With two or more distances, `b` is fitted to the athlete (clamped
1.01-1.15); with one, the published default `b = 1.06` is used. Fresh HYROX run pace is the
Riegel-predicted pace at a reference distance (default 10 km, editable), because HYROX running is
8 km spread across a 60-120 minute effort.

Other pace estimates are blended in (weighted mean):
- 8 x 1 km interval average + 5% (assumption, editable: intervals have rest).
- Run 1 of a multi-stage benchmark workout.

## 3. Aerobic endurance factor

The fitted Riegel exponent relative to 1.06 and the fade across interval reps (assumption: 3% fade is
typical, each extra 1% adds 10%) set an **endurance factor** that scales how fast systemic fatigue
accumulates. Watch-file decoupling adds a third term (section 11, heart-rate model).

## 4. Station base times

The most recent test of each station, scaled to race standard:
- load: `t x (race load / test load)^k` (k = 1.0 sleds, 0.6 farmers and wall balls, 0.4 lunges)
- distance or reps: `t x (race qty / test qty)^e` (e = 1.0-1.08)
- fatigued tests are assumed 5% slower than fresh.

All exponents are assumptions and editable in **Data & Model**. Untested stations use the athlete's
manual estimate and widen the uncertainty.

## 5. Fatigue model (model assumption, transparent and editable)

Fatigue is a three-part state: **legs, grip, systemic**.

```
after each segment:  F[d] = F[d] x retention[d]^recoveryCapacity + load[segment][d] x minutes x intensity
segment slowdown %:  sum_d susceptibility[segment][d] x F[d]  x global x run/station slider x sensitivity x per-segment adj
```

- A sled push loads legs heavily, so the next run slows more than after a SkiErg.
- Grip builds through SkiErg, sled pull and row, which hurts the farmers carry.
- Legs recover faster between segments (retention 0.55) than systemic fatigue (0.93), so the run
  after a grip-dominant farmers carry recovers relative to the run after the row.
- Running faster than base pace costs more (intensity = (base / actual pace)^2), so a fast start
  causes more fatigue later. Pacing patterns: consistent, fast start, conservative start, progressive,
  custom.
- Breaks add rest time and allow partial recovery.

The defaults were hand-tuned so a typical recreational athlete shows the qualitative pattern reported by
Brandt et al. (2025), where runs 5, 6 and 8 were the slowest in a simulated race. **They are not fitted
to a large dataset.** Every coefficient is editable.

## 6. Personalisation from hybrid data

- **Hybrid runs** (1 km straight after one station): observed slowdown vs fresh pace is divided by the
  model's predicted slowdown for that transition. The ratio becomes a per-transition factor, and the
  pooled ratio (shrunk toward 1 while data is sparse) becomes the athlete's fatigue sensitivity.
- **Multi-stage benchmark workout** (first N run + station pairs in race order, recommended N = 5):
  for untested stations, a fresh-equivalent base is inferred by removing the fatigue the model expects
  at that race position. Each run's observed slowdown vs the model's in-race prediction adjusts that
  run's factor (partially, 0.7 power), and later runs inherit a damped pooled factor.
- **Erg files**: Concept2 or generic CSV pieces become SkiErg / Row station tests.

## 7. Race calibration

Each logged race or full simulation compares actual vs predicted:
- run splits recalibrate fatigue sensitivity (observed vs predicted decay across runs 2-8);
- run, station and Roxzone totals give level factors (log-ratio averages);
- weights: half-life 180 days, races 1.0, simulations 0.7, other divisions 0.5;
- shrinkage toward no change: `f = 1 + (mean - 1) x n / (n + 1)`.

## 8. Uncertainty

A seeded Monte Carlo (300 runs) perturbs running level, each station, fatigue sensitivity and Roxzone,
with spreads that depend on data quality (tested vs untested, number of hybrid tests, number of races).
**Optimistic = P10, conservative = P90, realistic = the deterministic central estimate.** This is
model uncertainty from your inputs, not a validated statistical confidence interval.

## 9. Roxzone

Two modes: direct times (entry + exit + transition per station + congestion), or venue distance
(metres per station / Roxzone pace + set-up). Roxzone pace defaults to run pace + 30% (assumption).
No official Roxzone distances are published; the generic default of 95 m per station comes from
a ~760 m whole-race estimate quoted by Kracey (citing Rox Lyfe). Spanish 26/27 events are listed as
venue profiles with metres left for the athlete to measure.

## 10. Target calculator and opportunities

Targets are solved by bisection **through the full model**, so improving a station also shortens the
runs after it. Improvement opportunities report the total saving per minute removed from each area,
including that fatigue knock-on.

## 11. Watch files (FIT)

The FIT decoder (`src/engine/fit.ts`) reads session, lap and record messages following the public
protocol. `src/engine/fitAnalysis.ts` then computes:

- **Aerobic decoupling (Pa:HR)**: speed per heartbeat in the first half of moving samples vs the second
  half. Coaching rule of thumb: under 5% is durable. Needs 10+ minutes of samples with speed and HR.
- **Cardiac drift**: the same ratio from lap averages, first two vs last two run laps.
- **Run fade**: last two vs first two run laps (same rule as 8 x 1 km intervals).
- **Run after station**: each run lap right after a station lap, vs the first run.

Saving converts run reps with recoveries between them (a rest lap, or a jog lap in a repeating fast /
slow pattern) to an interval test, or, in a session with stations, each run after a station to a
hybrid-run test. Laps 20% or more slower than the median of the faster half of run laps count as easy
(warm-up, cool-down, jog recovery) and are left out of the reps (assumption). A continuous run, even
one split into 1 km auto-laps, is not an interval test: only its heart-rate data is saved (as a
custom "Watch: durability" record, `watchOnlyRecord`). Each file also stores its highest HR, the
average HR, minutes and half-to-half speed change of the steady data, efficiency (m/min per beat, continuous
runs only), heart-rate recovery (drop in the first 60 s of a rest or jog lap of 60 s+ after an effort of at
least 85% of max) and, in sessions with stations, average HR per station and per run.

### Heart-rate model (`src/engine/heartRate.ts`, v1.6)

HRmax = highest HR in files and tests of the last 365 days (as in Smyth et al. 2022). Resting HR
assumed 60 bpm. Files older than 120 days are ignored; recency half-life 60 days. All slopes and limits
are assumptions unless marked.

1. **Durability.** Decoupling (or drift) of the latest three files, weighted: full weight for a steady
   effort (60-88% HRmax, 30+ min, halves within 5% in speed); x0.6 for drift only; x0.5 outside the HR
   band; x(min/30, 0.4-1) when short; unsteady files are dropped when a steady one exists, else x0.3; clamped to -5..25% per file. Then
   `D = clamp(1 + (d - 5) / 40, 0.85, 1.4)`, shrunk `D^(n/(n+1))`, and further `D^(2/(k+2))` with k
   measured runs after stations (hybrid runs + benchmark runs). Run i (0-based) fatigue x `D^(i/3.5)`.
   Endurance factor term `clamp(1 + (d - 5) / 15, 0.8, 1.5)` (replaces the v1.0 term `/25, 0.8-1.3`).
   Basis: Smyth et al. 2022 (decoupling onset marks pace loss; adding it cut marathon prediction error
   from 6.45% to 5.85%). Effect: 0% vs 20% decoupling about 2:10 on a 67 min doubles race and 3:40 on an 81 min singles race (was 41-55 s).
2. **HR cost per segment.** Average HR per station, and per run after run 1, from benchmark workouts and
   sessions with stations. Reserve x = (HR - 60) / (HRmax - 60). Systemic load of that segment x
   `clamp(e^(1.92 (x - 0.887)), 0.85, 1.25)`, shrunk `^(n/(n+1))`. 1.92 is Banister's TRIMP weighting;
   0.887 is the reserve of Brandt et al. 2025's median HYROX HR (171 of 185 bpm) with a 60 bpm rest.
   Applied via `athlete.systemicLoadFactor` in `race.ts` (also in `isolatedTransitionSlowdownPct`).
3. **HR recovery.** Effort-weighted mean drop; `clamp(1 + (bpm - 30) / 50, 0.8, 1.2)`, shrunk by
   effort count, multiplies recovery capacity via `athlete.hrRecovery` (Buchheit 2014; Daanen et al. 2012).
4. **Fitness trend.** Efficiency of steady runs (60-88% HRmax) within 28 days of the prediction date vs
   within 21 days of the newest running test, when the test is 14+ days older: fresh pace x
   `1 - clamp(0.5 x change, -3%, +3%)`.

`predict()` reports `heartRate.effectSec`: the seconds each signal changes the realistic finish,
found by switching it off. The calculator inherits the factors through `linkPlanToPrediction`.

### Watch files as benchmark workouts

Laps in the order run, SkiErg, run, sled push... (from the start, short distance-less laps under 45 s
treated as rest) are saved as one benchmark workout: run laps scaled to the race run distance, station
laps as station times, with average heart rate per station and run stored in `fit.stationHr` /
`fit.runHr` (used by the heart-rate cost factor, see above).

## 12. Doubles team

`src/engine/team.ts` combines two athletes' own predictions:

- Each partner's fresh station time is rescaled to the team division's loads and distances.
- **Runs**: run together, so each 1 km is the slower partner's time after their own fatigue.
- **Stations**: with solo times a and b, the recommended split gives both partners the same working time
  (A's share = b / (a + b)); the pair's solo-equivalent is the harmonic mean 2ab / (a + b). The race model
  applies the doubles station factor (0.6, assumption) for changeovers and harder short bouts. Other
  splits add a penalty of 0.5 x the work imbalance (the busier partner rests less; assumption).
- Fatigue uses the more fatigue-prone partner's factors. The range carries over the partners' average
  relative uncertainty.

## 13. Accuracy study

`src/engine/accuracy.ts`. Automatic snapshots (at most one per day when the prediction changes, at least
weekly) store model version, inputs counts, finish range and all 16 segments with P10/P90. For each
logged result, snapshots from 1-183 days before it (same division) are paired with it: error =
predicted - actual, MAE, bias, P10-P90 coverage, by horizon (1-7, 8-28, 29-56, 57-183 days), by model
version, and per segment for races with splits. Team snapshots and results are stored on the workspace.

### Progress over time

`src/engine/progress.ts`. For each day on which a test or race was logged (last 40 days with data), the
full prediction is re-run with only the tests and races dated on or before that day, and that day as
"today" for test ageing. It uses the current model settings (so the line shows the athlete changing, not
the model) and 120 simulated races per point instead of 300, so the range is a guide (assumption). The
team line replays both partners to the same days and combines them with the doubles model. Test trends
group repeated tests like the Tests page history (same kind, distance or station), need two or more
results, and show latest vs first result in %. Shown on Overview and on the team page.

## Sources

- HYROX 25/26 Singles Rulebook R1: https://hyroxdach.com/wp-content/uploads/2025/06/25_26-Singles-Rulebook_en_R1.pdf
- HYROX 25/26 Doubles Rulebook R1: https://hyrox.co.in/wp-content/uploads/2025/06/25-26-Doubles-Rulebook_en_R1.pdf
- Brandt T, Ebel C, Lebahn C, Schmidt A. Acute physiological responses and performance determinants in Hyrox. Front Physiol 2025;16:1519240. https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2025.1519240/full
- Box Life Magazine, 700,000 HYROX results analysed (pyrox data): https://boxlifemagazine.com/700000-hyrox-results-analysed-here-is-exactly-where-your-finish-time-actually-ranks/
- Kracey, HYROX Roxzone (HyroxDataLab Utrecht analysis): https://kracey.com/blog/hyrox-roxzone
- anabelavila.com Spanish HYROX event pages: https://anabelavila.com/en/hyrox/valencia/ and https://anabelavila.com/en/hyrox/madrid
- Riegel PS. Athletic records and human endurance. American Scientist 1981;69:285-290.
- Smyth B, Maunder E, Meyler S, Hunter B, Muniz-Pumares D. Decoupling of internal and external workload during a marathon: an analysis of durability in 82,303 recreational runners. Sports Med 2022. https://link.springer.com/article/10.1007/s40279-022-01680-5
- Banister EW. Modeling elite athletic performance. In: MacDougall JD, Wenger HA, Green HJ (eds). Physiological Testing of the High-Performance Athlete. Human Kinetics, 1991 (TRIMP).
- Buchheit M. Monitoring training status with HR measures: do all roads lead to Rome? Front Physiol 2014;5:73.
- Daanen HAM, Lamberts RP, Kallen VL, Jin A, Van Meeteren NLU. A systematic review on heart-rate recovery to monitor changes in training status in athletes. Int J Sports Physiol Perform 2012;7(3):251-260.
