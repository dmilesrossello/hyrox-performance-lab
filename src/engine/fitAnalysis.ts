/**
 * Fatigue analysis of a watch activity (FIT) and conversion into tests the prediction engine
 * already understands. Metrics:
 *  - Run fade: pace of the last two run laps vs the first two (same rule as 8 x 1 km intervals).
 *  - Cardiac drift: running efficiency (speed per heartbeat) of the last run laps vs the first.
 *  - Aerobic decoupling (Pa:HR): speed/HR ratio in the first vs second half of continuous moving
 *    data. Common coaching rule of thumb: under ~5% means good aerobic durability.
 *  - Run-after-station slowdown: each run lap that follows a station lap, against the first run.
 *  - Heart-rate data for the prediction's heart-rate model (src/engine/heartRate.ts): highest HR,
 *    steady HR and efficiency (speed per heartbeat) of continuous runs, HR recovery in the first
 *    60 s of rest after hard efforts, and average HR per station and per run in hybrid sessions.
 *
 * Only run reps separated by recoveries are an interval session. A continuous run split by the
 * watch's auto-lap (every 1 km, say) is not: its easy pace says nothing about race pace.
 */
import type { FitActivity, FitLap } from './fit'
import { STATION_IDS, type StationId } from './standards'
import { emptyTest, type FitMetrics, type TestRecord } from './records'

export type LapRole = 'run' | 'rest' | 'ignore' | StationId

/**
 * Model assumption: a run lap this much slower than your fast laps (the median of the faster half)
 * is easy running, a jog recovery, warm-up or cool-down, not an interval rep.
 */
export const EASY_LAP_FACTOR = 1.2

const lapPace = (l: FitLap) => (l.distanceM && l.distanceM >= 200 && l.timerSec > 0 ? l.timerSec / (l.distanceM / 1000) : null)

/** Pace (s/km) above which a lap counts as easy: EASY_LAP_FACTOR x the median of the faster half. */
function easyPaceCutoff(paces: number[]): number | null {
  if (!paces.length) return null
  const fast = [...paces].sort((a, b) => a - b).slice(0, Math.ceil(paces.length / 2))
  const mid = fast.length / 2
  const median = fast.length % 2 ? fast[Math.floor(mid)] : (fast[mid - 1] + fast[mid]) / 2
  return median * EASY_LAP_FACTOR
}

export interface FitAnalysis {
  runLaps: { lap: FitLap; paceSecPerKm: number; afterStation: StationId | null }[]
  fadePct: number | null
  cardiacDriftPct: number | null
  decouplingPct: number | null
  /** Run laps right after a station, slower than the first run by this much. */
  hybrid: { afterStation: StationId; paceSecPerKm: number; slowdownPct: number }[]
  /** Highest heart rate in the file (records, laps or session). */
  hrMaxBpm: number | null
  /** Average HR and minutes of the steady moving data used for decoupling. */
  steadyHr: number | null
  steadyMin: number | null
  /** Speed change from the first to the second half of the steady data (%): a steady effort is near 0. */
  steadySpeedChangePct: number | null
  /** Continuous runs only: metres per minute per beat over the steady data. */
  efficiency: number | null
  /** Average HR drop over the first 60 s of rest after hard efforts, and how many efforts. */
  hrRecoveryBpm: number | null
  hrRecoveryCount: number
  /** Sessions with stations: average HR per station lap, and per run lap (in order). */
  stationHr: Partial<Record<StationId, number>>
  runHr: (number | null)[]
}

/** A lap looks like running if the watch says so, or it moves at running speed over a real distance. */
export function guessRoles(act: FitActivity): LapRole[] {
  const isRun = (l: FitLap) => {
    if (l.sport === 'running') return true
    const speed = l.avgSpeed ?? (l.distanceM && l.timerSec ? l.distanceM / l.timerSec : null)
    return !!l.distanceM && l.distanceM >= 400 && speed != null && speed >= 2.2 && speed <= 6.5
  }
  // very short laps without distance (a lap press in the Roxzone) are rest
  const isShort = (l: FitLap) => !l.distanceM && l.timerSec < 45
  const roles: LapRole[] = act.laps.map((l) => (isRun(l) ? 'run' : 'rest'))
  // HYROX-style alternation (run, station, run, station...) ignoring short rest laps: label stations in race order
  const work = roles.map((_, i) => i).filter((i) => !(roles[i] === 'rest' && isShort(act.laps[i])))
  const nonRun = work.filter((i) => roles[i] !== 'run')
  const alternates = nonRun.length >= 2 && nonRun.length <= 8 && work.every((i, k) => (roles[i] === 'run') === (k % 2 === 0))
  if (alternates) nonRun.forEach((i, k) => (roles[i] = STATION_IDS[k]))
  markJogRecoveries(act, roles)
  return roles
}

/**
 * Reps with jog recoveries: an easy run lap between two fast run laps is a recovery (rest). Only
 * when the pattern repeats (fast, jog, fast, jog...), so one slow hilly lap in an easy run stays a run.
 */
function markJogRecoveries(act: FitActivity, roles: LapRole[]) {
  const pace = act.laps.map((l, i) => (roles[i] === 'run' ? lapPace(l) : null))
  const cutoff = easyPaceCutoff(pace.filter((p): p is number => p != null))
  if (cutoff == null) return
  const fast = (i: number) => pace[i] != null && pace[i]! < cutoff
  const jogs = pace.map((_, i) => i).filter((i) => pace[i] != null && pace[i]! >= cutoff && fast(i - 1) && fast(i + 1))
  if (jogs.length < 2) return
  const span = pace.slice(jogs[0] - 1, jogs[jogs.length - 1] + 2)
  const fastInSpan = span.filter((p) => p != null && p < cutoff).length
  if (jogs.length >= fastInSpan - 1) jogs.forEach((i) => (roles[i] = 'rest'))
}

/**
 * The interval reps in a session: run laps (not easy) with a recovery lap (rest) between at least
 * two of them. A continuous run, auto-lapped or not, has no reps and returns [].
 */
export function intervalReps(act: FitActivity, a: FitAnalysis, roles: LapRole[]): FitAnalysis['runLaps'] {
  const pos = new Map(act.laps.map((l, i) => [l, i]))
  const idx = a.runLaps.map((r) => pos.get(r.lap) ?? -1)
  const hasRecovery = idx.some((i, k) => k > 0 && roles.slice(idx[k - 1] + 1, i).includes('rest'))
  if (!hasRecovery) return []
  const cutoff = easyPaceCutoff(a.runLaps.map((r) => r.paceSecPerKm))
  const work = a.runLaps.filter((r) => cutoff == null || r.paceSecPerKm < cutoff)
  return work.length >= 2 ? work : []
}

const isStation = (r: LapRole): r is StationId => (STATION_IDS as readonly string[]).includes(r)

export function analyseFit(act: FitActivity, roles: LapRole[]): FitAnalysis {
  const runLaps: FitAnalysis['runLaps'] = []
  act.laps.forEach((lap, i) => {
    if (roles[i] !== 'run' || !lap.distanceM || lap.distanceM < 200 || lap.timerSec <= 0) return
    const prev = i > 0 ? roles[i - 1] : null
    runLaps.push({ lap, paceSecPerKm: lap.timerSec / (lap.distanceM / 1000), afterStation: prev && isStation(prev) ? prev : null })
  })
  const paces = runLaps.map((r) => r.paceSecPerKm)
  let fadePct: number | null = null
  if (paces.length >= 4) {
    const first = (paces[0] + paces[1]) / 2
    const last = (paces[paces.length - 1] + paces[paces.length - 2]) / 2
    fadePct = (last / first - 1) * 100
  }
  let cardiacDriftPct: number | null = null
  const eff = runLaps.filter((r) => r.lap.avgHr).map((r) => 1000 / r.paceSecPerKm / r.lap.avgHr!)
  if (eff.length >= 4) {
    const first = (eff[0] + eff[1]) / 2
    const last = (eff[eff.length - 1] + eff[eff.length - 2]) / 2
    cardiacDriftPct = (first / last - 1) * 100
  }
  const fresh = paces[0]
  const hybrid = fresh
    ? runLaps.slice(1).filter((r) => r.afterStation).map((r) => ({ afterStation: r.afterStation!, paceSecPerKm: r.paceSecPerKm, slowdownPct: (r.paceSecPerKm / fresh - 1) * 100 }))
    : []
  const base = { runLaps, fadePct, cardiacDriftPct, decouplingPct: decoupling(act), hybrid }

  // ---- heart-rate data ----
  const hrs = [act.maxHr, ...act.laps.map((l) => l.maxHr), ...act.records.map((r) => r.hr)].filter((x): x is number => x != null && x > 60 && x < 240)
  const hrMaxBpm = hrs.length ? Math.max(...hrs) : null
  const pts = steadySamples(act)
  const steadyHr = pts.length >= 600 ? pts.reduce((a, r) => a + r.hr!, 0) / pts.length : null
  const steadyMin = pts.length >= 600 ? (pts[pts.length - 1].t - pts[0].t) / 60 : null
  const meanSpeed = (xs: typeof pts) => xs.reduce((a, r) => a + r.speed!, 0) / xs.length
  const half = Math.floor(pts.length / 2)
  const steadySpeedChangePct = pts.length >= 600 ? (meanSpeed(pts.slice(half)) / meanSpeed(pts.slice(0, half)) - 1) * 100 : null
  const hasStations = roles.some(isStation)
  const continuous = !hasStations && !roles.includes('rest') && intervalReps(act, base as FitAnalysis, roles).length === 0
  const efficiency = continuous && steadyHr ? (pts.reduce((a, r) => a + r.speed!, 0) / pts.length) * 60 / steadyHr : null
  const rec = hrRecovery(act, roles, hrMaxBpm)
  const stationHr: Partial<Record<StationId, number>> = {}
  const runHr: (number | null)[] = []
  if (hasStations) {
    act.laps.forEach((l, i) => {
      const r = roles[i]
      if (isStation(r) && l.avgHr) stationHr[r] = l.avgHr
      if (r === 'run') runHr.push(l.avgHr)
    })
  }
  return { ...base, hrMaxBpm, steadyHr, steadyMin, steadySpeedChangePct, efficiency, hrRecoveryBpm: rec.bpm, hrRecoveryCount: rec.count, stationHr, runHr }
}

/** Moving samples with heart rate (speed > 1.5 m/s, HR > 60). */
function steadySamples(act: FitActivity) {
  return act.records.filter((r) => r.hr && r.hr > 60 && r.speed != null && r.speed > 1.5)
}

/** Pa:HR decoupling over moving samples (speed > 1.5 m/s, HR present). Needs 10+ minutes of data. */
export function decoupling(act: FitActivity): number | null {
  const pts = steadySamples(act)
  if (pts.length < 600) return null
  const half = Math.floor(pts.length / 2)
  const ratio = (xs: typeof pts) => xs.reduce((a, r) => a + r.speed!, 0) / xs.reduce((a, r) => a + r.hr!, 0)
  return (ratio(pts.slice(0, half)) / ratio(pts.slice(half)) - 1) * 100
}

/**
 * Heart-rate recovery: for each work lap (run or station) followed by a rest lap of 60 s or more,
 * the peak HR in the last 10 s of work minus the HR 60 s into the rest. Only hard efforts count
 * (peak at least HR_RECOVERY_MIN_PEAK of the file's highest HR), as recovery after easy work says little.
 */
export const HR_RECOVERY_MIN_PEAK = 0.85

export function hrRecovery(act: FitActivity, roles: LapRole[], hrMax: number | null): { bpm: number | null; count: number } {
  if (!hrMax || !act.records.length) return { bpm: null, count: 0 }
  const drops: number[] = []
  const hrAt = (t: number) => {
    let best: number | null = null
    let bestDt = 4
    for (const r of act.records) {
      const dt = Math.abs(r.t - t)
      if (r.hr && dt < bestDt) {
        best = r.hr
        bestDt = dt
      }
    }
    return best
  }
  act.laps.forEach((l, i) => {
    const next = act.laps[i + 1]
    if (!next || roles[i] === 'rest' || roles[i] === 'ignore' || roles[i + 1] !== 'rest' || next.timerSec < 60) return
    const end = l.startSec + l.elapsedSec
    const peakHrs = act.records.filter((r) => r.hr && r.t >= end - 10 && r.t <= end).map((r) => r.hr!)
    if (!peakHrs.length) return
    const peak = Math.max(...peakHrs)
    const after = hrAt(end + 60)
    if (after == null || peak < HR_RECOVERY_MIN_PEAK * hrMax) return
    drops.push(peak - after)
  })
  return drops.length ? { bpm: drops.reduce((a, b) => a + b, 0) / drops.length, count: drops.length } : { bpm: null, count: 0 }
}

/** Everything from an analysed file that the prediction uses, for TestRecord.fit. */
export function fitMetrics(fileName: string, a: FitAnalysis): FitMetrics {
  const m: FitMetrics = {
    fileName,
    decouplingPct: a.decouplingPct,
    cardiacDriftPct: a.cardiacDriftPct,
    fadePct: a.fadePct,
    hrMaxBpm: a.hrMaxBpm,
    steadyHr: a.steadyHr,
    steadyMin: a.steadyMin,
    steadySpeedChangePct: a.steadySpeedChangePct,
    efficiency: a.efficiency,
    hrRecoveryBpm: a.hrRecoveryBpm,
    hrRecoveryCount: a.hrRecoveryCount,
  }
  if (Object.keys(a.stationHr).length) {
    m.stationHr = a.stationHr
    m.runHr = a.runHr
  }
  return m
}

/**
 * A file that gives no test (a steady run, say) is still kept as a custom 'Watch: heart rate'
 * record so its durability, efficiency and recovery data reach the prediction.
 */
export function watchOnlyRecord(act: FitActivity, a: FitAnalysis, fileName: string): TestRecord {
  const t = emptyTest('custom', (act.startTime ?? new Date()).toISOString().slice(0, 10))
  t.distanceM = act.totalDistanceM
  t.resultSec = Math.round(act.totalElapsedSec ?? 0)
  t.avgHr = act.avgHr
  t.maxHr = act.maxHr
  t.customName = 'Watch: durability'
  t.notes = `From watch file ${fileName}`
  t.fit = fitMetrics(fileName, a)
  return t
}

/**
 * A run / station / run / station... session with stations in race order from the SkiErg is a
 * benchmark workout. Returns its splits in the benchmark format [run1, st1, run2, st2, ...], run
 * times normalised to the race run distance, or null if the laps do not form that pattern.
 * Rest and ignored laps are skipped; a run after the last station is not part of the format.
 */
export function benchmarkSplits(act: FitActivity, roles: LapRole[], runDistanceM = 1000): { splits: number[]; stationHr: Partial<Record<StationId, number>>; runHr: (number | null)[] } | null {
  const seq = act.laps.map((l, i) => ({ l, r: roles[i] })).filter((x) => x.r !== 'rest' && x.r !== 'ignore')
  const splits: number[] = []
  const stationHr: Partial<Record<StationId, number>> = {}
  const runHr: (number | null)[] = []
  let k = 0
  for (let i = 0; i + 1 < seq.length; i += 2) {
    const run = seq[i]
    const st = seq[i + 1]
    if (run.r !== 'run' || st.r !== STATION_IDS[k]) return k >= 2 ? { splits, stationHr, runHr } : null
    if (!run.l.distanceM || run.l.distanceM < 200 || run.l.timerSec <= 0 || st.l.timerSec <= 0) return null
    splits.push(Math.round(run.l.timerSec * (runDistanceM / run.l.distanceM)), Math.round(st.l.timerSec))
    if (st.l.avgHr) stationHr[STATION_IDS[k]] = st.l.avgHr
    runHr.push(run.l.avgHr)
    k++
    if (k === 8) break
  }
  return k >= 2 ? { splits, stationHr, runHr } : null
}

/**
 * Tests to save from an analysed activity. A benchmark-workout pattern (see benchmarkSplits) becomes
 * one benchmark workout test. Otherwise run reps with recoveries between them become an interval test
 * (paces per km, easy warm-up / cool-down laps left out); a continuous run (e.g. auto-laps every 1 km)
 * gives no test here, only durability metrics. In a session with stations, each run straight after a
 * station becomes a hybrid-run test instead.
 * Durability metrics ride along on the first saved test so the prediction can use them.
 */
export function fitToTests(act: FitActivity, a: FitAnalysis, fileName: string, roles?: LapRole[], runDistanceM = 1000): TestRecord[] {
  const date = (act.startTime ?? new Date()).toISOString().slice(0, 10)
  const note = `From watch file ${fileName}`
  const out: TestRecord[] = []
  const fit: FitMetrics = fitMetrics(fileName, a)
  // Benchmark workout pattern: one stage_sim test carries everything (it already measures run-after-station decay).
  const bench = roles ? benchmarkSplits(act, roles, runDistanceM) : null
  if (bench) {
    const t = emptyTest('stage_sim', date)
    t.reps = bench.splits.length / 2
    t.splitsSec = bench.splits
    t.resultSec = bench.splits.reduce((x, y) => x + y, 0)
    t.avgHr = act.avgHr
    t.maxHr = act.maxHr
    t.fit = { ...fit, stationHr: { ...fit.stationHr, ...bench.stationHr }, runHr: bench.runHr }
    t.notes = `${note}. ${t.reps}-stage benchmark workout read from laps.`
    return [t]
  }
  const stationGaps = a.runLaps.some((r) => r.afterStation)
  const reps = stationGaps ? [] : intervalReps(act, a, roles ?? guessRoles(act))
  if (reps.length >= 2) {
    const t = emptyTest('intervals', date)
    t.splitsSec = reps.map((r) => Math.round(r.paceSecPerKm))
    t.resultSec = Math.round(t.splitsSec.reduce((x, y) => x + y, 0) / t.splitsSec.length)
    t.avgHr = act.avgHr
    t.maxHr = act.maxHr
    t.fit = fit
    t.notes = `${note}. ${reps.length} run reps, paces normalised to per-km.`
    out.push(t)
  }
  for (const h of a.hybrid) {
    const t = emptyTest('hybrid_run', date)
    t.afterStationId = h.afterStation
    t.resultSec = Math.round(h.paceSecPerKm)
    t.notes = note
    if (!out.some((x) => x.fit)) {
      t.fit = fit
      t.avgHr = act.avgHr
      t.maxHr = act.maxHr
    }
    out.push(t)
  }
  return out
}
