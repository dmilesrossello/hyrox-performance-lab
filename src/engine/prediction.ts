/**
 * PREDICTION ENGINE
 * Turns fitness tests (and, when available, logged races/simulations) into a calibrated race plan,
 * then quantifies uncertainty with a seeded Monte Carlo simulation.
 *
 * Pipeline
 *  1. Fresh running pace   - Riegel power-law fit to running time trials (T = a * d^b), evaluated at
 *                            a reference distance (default 10 km), blended with 8 x 1 km interval data.
 *  2. Aerobic endurance    - the fitted Riegel exponent b and interval-split decay set the athlete's
 *                            endurance factor (how fast systemic fatigue accumulates).
 *  3. Station base times   - the latest test per station, scaled to the race load and distance, with a
 *                            penalty removed when the test was done fatigued.
 *  4. Personal fatigue     - each hybrid run (1 km straight after a station) is compared with what the
 *                            model predicts; the ratio becomes a personal fatigue factor for that
 *                            transition and, pooled, an overall fatigue sensitivity.
 *  5. Race calibration     - logged races / simulations adjust running, station and Roxzone levels and
 *                            the fatigue sensitivity, with recency weighting and shrinkage toward 1.
 *  6. Uncertainty          - Monte Carlo over input uncertainty (wider when data is missing or old).
 *
 * Heart rate from watch files (src/engine/heartRate.ts) feeds steps 1, 2 and 4: a fitness-trend
 * correction of fresh pace, durability (late-run fatigue and endurance factor), heart-rate cost per
 * segment and heart-rate recovery.
 */
import { scaleRoxzone, type FatigueModelParams, type RacePlan } from './model'
import { changeDivision, clonePlan } from './plan'
import { evaluateRace, isolatedTransitionSlowdownPct, scaledStationBase, type RaceResult } from './race'
import type { RaceRecord, TestRecord } from './records'
import { mulberry32, normal, percentile } from './random'
import { analyseHeartRate, type HeartRateAnalysis } from './heartRate'
import { STATION_IDS, STATION_META, type DivisionStandard, type StationId } from './standards'
import { clamp, formatDuration as formatSec } from './time'

export interface PredictionOptions {
  useCalibration: boolean
  monteCarloRuns: number
  seed: number
  /** ISO date used to age tests and races. */
  asOf: string
}

export const DEFAULT_PREDICTION_OPTIONS: PredictionOptions = {
  useCalibration: true,
  monteCarloRuns: 400,
  seed: 42,
  asOf: new Date().toISOString().slice(0, 10),
}

export interface PaceEstimate {
  source: string
  paceSec: number
  weight: number
}

export interface StationDerivation {
  baseSec: number
  source: 'test' | 'simulation' | 'manual'
  testDate?: string
  note: string
}

export interface HybridDerivation {
  afterStationId: StationId
  runIndex: number
  observedPct: number
  predictedPct: number
  factor: number
  date: string
}

export interface SimulationDerivation {
  date: string
  stages: number
  stationsInferred: StationId[]
  runs: { runIndex: number; observedPct: number; predictedPct: number; factor: number }[]
}

export interface CalibrationResult {
  n: number
  runFactor: number
  stationFactor: number
  roxzoneFactor: number
  fatigueFactor: number
  applied: boolean
  notes: string[]
}

export interface DataQuality {
  score: number
  label: 'Low' | 'Fair' | 'Good' | 'High'
  notes: string[]
}

export interface PredictionResult {
  plan: RacePlan
  realistic: RaceResult
  optimisticSec: number
  conservativeSec: number
  percentiles: { p5: number; p10: number; p25: number; p50: number; p75: number; p90: number; p95: number }
  segmentRanges: Record<string, { p10: number; p90: number }>
  running: {
    freshPaceSec: number
    riegelExponent: number
    riegelFitted: boolean
    estimates: PaceEstimate[]
    intervalDecayPct: number | null
    /** Aerobic decoupling (or cardiac drift) from the latest watch file, if any. */
    decouplingPct: number | null
    enduranceFactor: number
  }
  stations: Record<StationId, StationDerivation>
  hybrid: HybridDerivation[]
  simulation: SimulationDerivation | null
  calibration: CalibrationResult
  dataQuality: DataQuality
  /** What heart rate from watch files changed, and by how many seconds. */
  heartRate: HeartRateAnalysis
}

const dayMs = 86_400_000
export function ageDays(date: string, asOf: string): number {
  return Math.max(0, (Date.parse(asOf) - Date.parse(date)) / dayMs)
}

function latest<T extends { date: string }>(items: T[]): T | undefined {
  return [...items].sort((a, b) => b.date.localeCompare(a.date))[0]
}

/** Least-squares fit of log(t) = log(a) + b log(d). Returns null with fewer than 2 distinct distances. */
export function fitRiegel(points: { distanceM: number; timeSec: number }[]): { a: number; b: number } | null {
  const distinct = new Set(points.map((p) => p.distanceM))
  if (distinct.size < 2) return null
  const xs = points.map((p) => Math.log(p.distanceM))
  const ys = points.map((p) => Math.log(p.timeSec))
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = ys.reduce((a, b) => a + b, 0) / ys.length
  let num = 0
  let den = 0
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my)
    den += (xs[i] - mx) ** 2
  }
  const b = num / den
  const a = Math.exp(my - b * mx)
  return { a, b }
}

/** Riegel prediction from one known performance. */
export function riegel(timeSec: number, fromM: number, toM: number, exponent: number): number {
  return timeSec * Math.pow(toM / fromM, exponent)
}

/** Scale a station test result to the division's race standard. */
export function normaliseStationTest(t: TestRecord, division: DivisionStandard, model: FatigueModelParams): number {
  const id = t.stationId!
  const std = division.stations[id]
  let sec = t.resultSec
  const qty = std.unit === 'reps' ? t.reps ?? t.distanceM : t.distanceM ?? t.reps
  if (qty && qty > 0) sec *= Math.pow(std.quantity / qty, model.quantityExponent[id])
  if (std.loadKg && t.loadKg && t.loadKg > 0) sec *= Math.pow(std.loadKg / t.loadKg, model.loadExponent[id])
  if (t.condition === 'fatigued') sec /= 1 + model.fatiguedTestPenaltyPct / 100
  return sec
}

function geoMean(xs: number[]): number {
  return Math.exp(xs.reduce((a, x) => a + Math.log(x), 0) / xs.length)
}

/**
 * Build the athlete's baseline plan from tests. `basePlan` supplies the division, Roxzone,
 * model parameters and manual station estimates for anything that has not been tested.
 */
export function buildPlanFromTests(
  basePlan: RacePlan,
  tests: TestRecord[],
  asOf: string,
): Pick<PredictionResult, 'plan' | 'running' | 'stations' | 'hybrid' | 'simulation' | 'heartRate'> {
  const plan = clonePlan(basePlan)
  const model = plan.model
  // reset per-segment manual modifiers: the prediction is a clean baseline
  plan.controls = { ...plan.controls, runPaceDeltaSec: 0, roxzoneDeltaSec: 0, stationDeltaSec: Object.fromEntries(STATION_IDS.map((id) => [id, 0])) as Record<StationId, number> }
  plan.runs.forEach((r) => {
    r.overrideSec = null
    r.decayPct = 0
    r.fatigueAdjPct = 0
  })
  for (const id of STATION_IDS) {
    plan.stations[id].overrideSec = null
    plan.stations[id].fatigueAdjPct = 0
    plan.stations[id].loadKg = plan.division.stations[id].loadKg
    plan.stations[id].quantity = plan.division.stations[id].quantity
  }

  // ---- 1. Running ----
  const runTTs = tests.filter((t) => t.category === 'run_tt' && t.distanceM && t.resultSec > 0 && t.condition === 'fresh')
  const byDist = new Map<number, TestRecord>()
  for (const t of runTTs) {
    const cur = byDist.get(t.distanceM!)
    if (!cur || t.date > cur.date) byDist.set(t.distanceM!, t)
  }
  const points = [...byDist.values()].map((t) => ({ distanceM: t.distanceM!, timeSec: t.resultSec }))
  const fit = fitRiegel(points)
  const refM = model.runReferenceDistanceKm * 1000
  const estimates: PaceEstimate[] = []
  let riegelExponent = model.defaultRiegelExponent
  let riegelFitted = false
  if (fit) {
    riegelExponent = clamp(fit.b, 1.01, 1.15)
    riegelFitted = true
    // evaluate through the centroid with the clamped exponent
    const preds = points.map((p) => riegel(p.timeSec, p.distanceM, refM, riegelExponent))
    estimates.push({ source: `Riegel fit to ${points.length} time trials (b = ${riegelExponent.toFixed(3)})`, paceSec: geoMean(preds) / model.runReferenceDistanceKm, weight: 2 })
  } else if (points.length === 1) {
    const p = points[0]
    estimates.push({
      source: `${p.distanceM / 1000} km time trial via Riegel (b = ${riegelExponent})`,
      paceSec: riegel(p.timeSec, p.distanceM, refM, riegelExponent) / model.runReferenceDistanceKm,
      weight: 1,
    })
  }

  const intervals = latest(tests.filter((t) => t.category === 'intervals' && (t.resultSec > 0 || t.splitsSec.length > 0)))
  let intervalDecayPct: number | null = null
  if (intervals) {
    const splits = intervals.splitsSec.filter((s) => s > 0)
    const avg = splits.length ? splits.reduce((a, b) => a + b, 0) / splits.length : intervals.resultSec
    estimates.push({ source: `8 x 1 km intervals avg ${Math.round(avg)} s + ${model.intervalToRacePct}%`, paceSec: avg * (1 + model.intervalToRacePct / 100), weight: 1 })
    if (splits.length >= 4) {
      const first = (splits[0] + splits[1]) / 2
      const last = (splits[splits.length - 1] + splits[splits.length - 2]) / 2
      intervalDecayPct = (last / first - 1) * 100
    }
  }

  const sim = latest(tests.filter((t) => t.category === 'stage_sim' && t.splitsSec.filter((x) => x > 0).length >= 2))
  const runKm = plan.division.runDistanceM / 1000
  if (sim && sim.splitsSec[0] > 0) {
    estimates.push({ source: `Benchmark workout Run 1 (${sim.date})`, paceSec: sim.splitsSec[0] / runKm, weight: 1 })
  }

  let freshPaceSec = plan.runs[0].basePaceSec
  if (estimates.length) {
    const w = estimates.reduce((a, e) => a + e.weight, 0)
    freshPaceSec = estimates.reduce((a, e) => a + e.paceSec * e.weight, 0) / w
  }

  // Heart rate: a fitness-trend correction when the running tests are older than recent steady runs.
  const paceDates = [...byDist.values()].map((t) => t.date).concat(intervals ? [intervals.date] : [], sim ? [sim.date] : [])
  const runTestDate = estimates.length && paceDates.length ? paceDates.sort().reverse()[0] : null
  const heartRate = analyseHeartRate(tests, asOf, runTestDate)
  if (heartRate.trend) freshPaceSec *= heartRate.trend.factor
  plan.runs.forEach((r) => (r.basePaceSec = freshPaceSec))

  // ---- 2. Endurance factor ----
  const endParts: number[] = []
  if (riegelFitted) endParts.push(clamp((riegelExponent - 1) / (model.defaultRiegelExponent - 1), 0.6, 1.6))
  // Assumption: ~3% fade from first to last pair of 8 x 1 km reps is "typical"; each extra 1% adds 10%.
  if (intervalDecayPct != null) endParts.push(clamp(1 + (intervalDecayPct - 3) / 10, 0.7, 1.5))
  heartRate.enduranceWithoutHr = endParts.length ? geoMean(endParts) : 1
  // Watch files: aerobic decoupling (pooled over the latest files, see heartRate.ts).
  const decouplingPct = heartRate.durability?.decouplingPct ?? null
  if (heartRate.durability) endParts.push(heartRate.durability.enduranceFactor)
  const enduranceFactor = endParts.length ? geoMean(endParts) : 1
  plan.athlete.enduranceFactor = enduranceFactor
  // Heart-rate cost per segment, recovery and late-run durability.
  const cost = Object.fromEntries(Object.entries(heartRate.cost).map(([k, v]) => [k, v!.factor]))
  plan.athlete.systemicLoadFactor = Object.keys(cost).length ? cost : undefined
  plan.athlete.hrRecovery = heartRate.recovery?.factor
  if (heartRate.durability) {
    // Direct evidence of run fatigue (hybrid runs, benchmark runs) outweighs a heart-rate proxy.
    const direct =
      tests.filter((t) => t.category === 'hybrid_run' && t.afterStationId && t.resultSec > 0).length +
      (sim ? Math.max(0, Math.floor(sim.splitsSec.length / 2) - 1) : 0)
    plan.athlete.runDurability = Math.pow(heartRate.durability.factor, 2 / (Math.min(direct, 8) + 2))
  } else plan.athlete.runDurability = undefined

  // ---- 3. Stations ----
  const stations = {} as Record<StationId, StationDerivation>
  for (const id of STATION_IDS) {
    const t = latest(tests.filter((x) => x.category === 'station' && x.stationId === id && x.resultSec > 0))
    if (t) {
      const sec = normaliseStationTest(t, plan.division, model)
      plan.stations[id].baseSec = sec
      const age = ageDays(t.date, asOf)
      stations[id] = {
        baseSec: sec,
        source: 'test',
        testDate: t.date,
        note: `${t.condition === 'fatigued' ? 'Fatigued test, adjusted. ' : ''}${age > 120 ? `Test is ${Math.round(age)} days old.` : ''}`.trim(),
      }
    } else {
      stations[id] = { baseSec: plan.stations[id].baseSec, source: 'manual', note: 'No test: using the calculator value.' }
    }
  }

  // ---- 4. Hybrid running ----
  const hybrid: HybridDerivation[] = []
  for (const id of STATION_IDS.slice(0, 7)) {
    const t = latest(tests.filter((x) => x.category === 'hybrid_run' && x.afterStationId === id && x.resultSec > 0))
    if (!t) continue
    const dist = t.distanceM && t.distanceM > 0 ? t.distanceM : 1000
    const observedPace = t.resultSec / (dist / 1000)
    const observedPct = (observedPace / freshPaceSec - 1) * 100
    const predictedPct = isolatedTransitionSlowdownPct(plan, id, scaledStationBase(plan, id))
    const factor = clamp(Math.max(observedPct, 0.5) / Math.max(predictedPct, 0.5), 0.25, 3)
    hybrid.push({ afterStationId: id, runIndex: STATION_IDS.indexOf(id) + 1, observedPct, predictedPct, factor, date: t.date })
  }
  if (hybrid.length) {
    const n = hybrid.length
    const pooled = Math.pow(geoMean(hybrid.map((h) => h.factor)), n / (n + 2)) // shrink toward 1
    plan.athlete.fatigueSensitivity = pooled
    plan.athlete.runTransitionFactor = [1, 1, 1, 1, 1, 1, 1, 1]
    for (const h of hybrid) plan.athlete.runTransitionFactor[h.runIndex] = h.factor / pooled
  }

  // ---- 4b. Multi-stage benchmark workout (first N run + station pairs in race order) ----
  let simulation: SimulationDerivation | null = null
  if (sim) {
    const stages = clamp(Math.floor(sim.splitsSec.length / 2), 1, 8)
    const doublesF = plan.division.format === 'doubles' ? model.doublesStationFactor : 1
    let r = evaluateRace(plan)
    const inferred: StationId[] = []
    for (let i = 0; i < stages; i++) {
      const id = STATION_IDS[i]
      const actual = sim.splitsSec[2 * i + 1]
      if (!(actual > 0)) continue
      const cur = stations[id]
      if (cur.source === 'manual' || (cur.testDate != null && sim.date > cur.testDate)) {
        // remove the fatigue the model expects at this point to recover a fresh-equivalent base time
        const implied = actual / (1 + r.stations[i].fatiguePct / 100) / doublesF
        plan.stations[id].baseSec = implied
        stations[id] = { baseSec: implied, source: 'simulation', testDate: sim.date, note: `Inferred from benchmark workout (${formatSec(actual)} at race position ${i + 1}).` }
        inferred.push(id)
      }
    }
    r = evaluateRace(plan)
    const runs: SimulationDerivation['runs'] = []
    for (let k = 1; k < stages; k++) {
      const actual = sim.splitsSec[2 * k]
      if (!(actual > 0)) continue
      const observedPct = (actual / (freshPaceSec * runKm) - 1) * 100
      const predictedPct = r.runs[k].fatiguePct
      const factor = clamp(Math.max(observedPct, 0.5) / Math.max(predictedPct, 0.5), 0.25, 3)
      runs.push({ runIndex: k, observedPct, predictedPct, factor })
      plan.athlete.runTransitionFactor[k] *= Math.pow(factor, 0.7) // one observation: partial trust
    }
    if (runs.length) {
      // runs after the benchmark's last stage inherit a damped pooled factor
      const pooled = Math.pow(geoMean(runs.map((x) => x.factor)), 0.5)
      for (let k = stages; k < 8; k++) plan.athlete.runTransitionFactor[k] *= pooled
    }
    simulation = { date: sim.date, stages, stationsInferred: inferred, runs }
  }

  return {
    plan,
    running: { freshPaceSec, riegelExponent, riegelFitted, estimates, intervalDecayPct, decouplingPct, enduranceFactor },
    stations,
    hybrid,
    simulation,
    heartRate,
  }
}

/** Calibrate a plan against logged races / simulations. Pure; returns a new plan. */
export function calibrateWithRaces(plan: RacePlan, races: RaceRecord[], asOf: string): { plan: RacePlan; calibration: CalibrationResult } {
  const notes: string[] = []
  const usable = races.filter((r) => r.totalSec > 0)
  const none: CalibrationResult = { n: 0, runFactor: 1, stationFactor: 1, roxzoneFactor: 1, fatigueFactor: 1, applied: false, notes: ['No races or simulations logged yet.'] }
  if (!usable.length) return { plan, calibration: none }

  const weightOf = (r: RaceRecord) =>
    Math.pow(0.5, ageDays(r.date, asOf) / 180) * (r.kind === 'race' ? 1 : 0.7) * (r.divisionId === plan.division.id ? 1 : 0.5)

  const shrink = (wmean: number, n: number) => 1 + (wmean - 1) * (n / (n + 1))

  // Step A: fatigue shape from run splits
  let next = clonePlan(plan)
  const withRuns = usable.filter((r) => r.runSplitsSec.length === 8 && r.runSplitsSec.every((x) => x != null && x > 0))
  let fatigueFactor = 1
  if (withRuns.length) {
    let wsum = 0
    let acc = 0
    for (const r of withRuns) {
      const pred = evaluateRace(r.divisionId === next.division.id ? next : changeDivision(next, r.divisionId))
      const splits = r.runSplitsSec as number[]
      const obsDecay = splits.slice(1).reduce((a, b) => a + b, 0) / 7 / splits[0] - 1
      const predDecay = pred.runs.slice(1).reduce((a, s) => a + s.timeSec, 0) / 7 / pred.runs[0].timeSec - 1
      const ratio = clamp(Math.max(obsDecay, 0.005) / Math.max(predDecay, 0.005), 0.3, 3)
      const w = weightOf(r)
      acc += Math.log(ratio) * w
      wsum += w
    }
    fatigueFactor = Math.exp((acc / wsum) * (withRuns.length / (withRuns.length + 1)))
    next.athlete.fatigueSensitivity *= fatigueFactor
    notes.push(`Run-split decay from ${withRuns.length} result(s) scaled fatigue sensitivity x${fatigueFactor.toFixed(2)}.`)
  }

  // Step B: levels
  let rw = 0, rAcc = 0, sw = 0, sAcc = 0, xw = 0, xAcc = 0
  for (const r of usable) {
    const pred = evaluateRace(r.divisionId === next.division.id ? next : changeDivision(next, r.divisionId))
    const w = weightOf(r)
    const runs = r.runSplitsSec.length === 8 && r.runSplitsSec.every((x) => x != null && x > 0) ? (r.runSplitsSec as number[]).reduce((a, b) => a + b, 0) : null
    const stVals = STATION_IDS.map((id) => r.stationSplitsSec[id])
    const sts = stVals.every((x) => x != null && x > 0) ? (stVals as number[]).reduce((a, b) => a + b, 0) : null
    const rox = r.roxzoneSec && r.roxzoneSec > 0 ? r.roxzoneSec : null
    if (runs != null && sts != null) {
      rAcc += Math.log(runs / pred.totals.runSec) * w
      rw += w
      sAcc += Math.log(sts / pred.totals.stationSec) * w
      sw += w
      const roxActual = rox ?? r.totalSec - runs - sts
      if (roxActual > 0) {
        xAcc += Math.log(roxActual / pred.totals.roxzoneSec) * w
        xw += w
      }
    } else {
      // total only: one overall factor for running and stations
      const f = Math.log(r.totalSec / pred.totals.totalSec)
      rAcc += f * w * 0.5
      rw += w * 0.5
      sAcc += f * w * 0.5
      sw += w * 0.5
    }
  }
  const n = usable.length
  const runFactor = rw ? shrink(Math.exp(rAcc / rw), n) : 1
  const stationFactor = sw ? shrink(Math.exp(sAcc / sw), n) : 1
  const roxzoneFactor = xw ? shrink(Math.exp(xAcc / xw), n) : 1
  next = clonePlan(next)
  next.runs.forEach((r) => (r.basePaceSec *= runFactor))
  for (const id of STATION_IDS) next.stations[id].baseSec *= stationFactor
  next.roxzone = scaleRoxzone(next.roxzone, roxzoneFactor)
  notes.push(`${n} result(s) used, weighted by recency (half-life 180 days), races > simulations, shrunk toward no change.`)
  return { plan: next, calibration: { n, runFactor, stationFactor, roxzoneFactor, fatigueFactor, applied: true, notes } }
}

export function assessDataQuality(tests: TestRecord[], races: RaceRecord[], asOf: string, derived: Pick<PredictionResult, 'running' | 'stations' | 'hybrid' | 'simulation'> & { heartRate?: HeartRateAnalysis }): DataQuality {
  const notes: string[] = []
  let score = 0
  const runTT = tests.filter((t) => t.category === 'run_tt' && t.condition === 'fresh')
  if (derived.running.riegelFitted) score += 25
  else if (runTT.length) {
    score += 15
    notes.push('Add a second running time trial (e.g. 1 km and 5 km) to fit your personal endurance curve.')
  } else notes.push('No running time trial: running pace is your manual calculator value.')
  if (derived.running.intervalDecayPct != null) score += 5
  else notes.push('An 8 x 1 km interval session with splits improves the repeated-running estimate.')
  const tested = STATION_IDS.filter((id) => derived.stations[id].source !== 'manual')
  score += tested.length * 5
  const untested = STATION_IDS.filter((id) => derived.stations[id].source === 'manual')
  if (untested.length) notes.push(`Untested stations: ${untested.map((id) => STATION_META[id].name).join(', ')}.`)
  score += Math.min(15, derived.hybrid.length * 3 + (derived.simulation ? 4 + derived.simulation.runs.length * 2 : 0))
  if (!derived.hybrid.length && !derived.simulation) notes.push('No hybrid data: fatigue uses model defaults. Do the 5-stage benchmark workout or a 1 km run straight after a station.')
  if (derived.heartRate && (derived.heartRate.durability || Object.keys(derived.heartRate.cost).length)) score += 5
  else notes.push('Upload watch files with heart rate (a steady 30+ minute run and a hybrid session) so your durability and station heart rate shape the prediction.')
  if (races.length) score += Math.min(15, races.length * 8)
  else notes.push('Log a HYROX race or full simulation to calibrate the model.')
  const allDates = [...tests.map((t) => t.date)]
  const old = allDates.filter((d) => ageDays(d, asOf) > 120).length
  if (old && allDates.length) {
    const pen = Math.round((old / allDates.length) * 15)
    score -= pen
    notes.push(`${old} test(s) are older than 120 days and may not reflect current fitness.`)
  }
  score = clamp(Math.round(score), 0, 100)
  const label = score >= 75 ? 'High' : score >= 50 ? 'Good' : score >= 25 ? 'Fair' : 'Low'
  return { score, label, notes }
}

/** Full prediction: tests -> plan -> calibration -> Monte Carlo. */
export function predict(
  basePlan: RacePlan,
  tests: TestRecord[],
  races: RaceRecord[],
  options: PredictionOptions = DEFAULT_PREDICTION_OPTIONS,
): PredictionResult {
  const derived = buildPlanFromTests(basePlan, tests, options.asOf)
  const { plan: calibrated, calibration } = options.useCalibration
    ? calibrateWithRaces(derived.plan, races, options.asOf)
    : { plan: derived.plan, calibration: { n: 0, runFactor: 1, stationFactor: 1, roxzoneFactor: 1, fatigueFactor: 1, applied: false, notes: ['Calibration switched off.'] } }
  const plan = calibrated
  const realistic = evaluateRace(plan)
  const heartRate = heartRateEffects(plan, derived.heartRate, realistic.totals.totalSec)

  // ---- Monte Carlo ----
  const rng = mulberry32(options.seed)
  const shrinkSigma = 1 / Math.sqrt(1 + calibration.n)
  const runSigma = (derived.running.riegelFitted ? 0.02 : derived.running.estimates.length ? 0.035 : 0.06) * shrinkSigma
  const stationSigma = (id: StationId) => ({ test: 0.04, simulation: 0.06, manual: 0.12 })[derived.stations[id].source] * shrinkSigma
  const fatigueSigma = (derived.hybrid.length >= 3 ? 0.15 : derived.hybrid.length ? 0.22 : 0.3) * shrinkSigma
  const roxSigma = 0.2 * shrinkSigma
  const totals: number[] = []
  const segSamples: Record<string, number[]> = {}
  for (const s of realistic.segments) segSamples[s.key] = []
  for (let k = 0; k < options.monteCarloRuns; k++) {
    const p = clonePlan(plan)
    const runF = Math.max(0.7, 1 + normal(rng) * runSigma)
    p.runs.forEach((r) => (r.basePaceSec *= runF))
    for (const id of STATION_IDS) p.stations[id].baseSec *= Math.max(0.5, 1 + normal(rng) * stationSigma(id))
    p.athlete.fatigueSensitivity *= Math.exp(normal(rng) * fatigueSigma)
    const roxF = Math.max(0.3, 1 + normal(rng) * roxSigma)
    p.roxzone = scaleRoxzone(p.roxzone, roxF)
    const r = evaluateRace(p)
    totals.push(r.totals.totalSec)
    for (const s of r.segments) segSamples[s.key].push(s.timeSec)
  }
  totals.sort((a, b) => a - b)
  const pc = (q: number) => percentile(totals, q)
  const segmentRanges: Record<string, { p10: number; p90: number }> = {}
  for (const [key, arr] of Object.entries(segSamples)) {
    arr.sort((a, b) => a - b)
    segmentRanges[key] = { p10: percentile(arr, 0.1), p90: percentile(arr, 0.9) }
  }

  return {
    plan,
    realistic,
    optimisticSec: pc(0.1),
    conservativeSec: pc(0.9),
    percentiles: { p5: pc(0.05), p10: pc(0.1), p25: pc(0.25), p50: pc(0.5), p75: pc(0.75), p90: pc(0.9), p95: pc(0.95) },
    segmentRanges,
    running: derived.running,
    stations: derived.stations,
    hybrid: derived.hybrid,
    simulation: derived.simulation,
    calibration,
    dataQuality: assessDataQuality(tests, races, options.asOf, derived),
    heartRate,
  }
}

/** Seconds each heart-rate signal adds to (or saves from) the realistic finish, by switching it off. */
export function heartRateEffects(plan: RacePlan, hr: HeartRateAnalysis, totalSec: number): HeartRateAnalysis {
  const without = (f: (p: RacePlan) => void) => {
    const p = clonePlan(plan)
    f(p)
    return totalSec - evaluateRace(p).totals.totalSec
  }
  const noDurability = (p: RacePlan) => {
    p.athlete.runDurability = undefined
    if (hr.durability) p.athlete.enduranceFactor = hr.enduranceWithoutHr
  }
  const noCost = (p: RacePlan) => (p.athlete.systemicLoadFactor = undefined)
  const noRecovery = (p: RacePlan) => (p.athlete.hrRecovery = undefined)
  const noTrend = (p: RacePlan) => hr.trend && p.runs.forEach((r) => (r.basePaceSec /= hr.trend!.factor))
  const effectSec = {
    durability: without(noDurability),
    cost: without(noCost),
    recovery: without(noRecovery),
    trend: without(noTrend),
    total: without((p) => [noDurability, noCost, noRecovery, noTrend].forEach((f) => f(p))),
  }
  return { ...hr, effectSec }
}

