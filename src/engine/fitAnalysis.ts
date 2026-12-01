/**
 * Fatigue analysis of a watch activity (FIT) and conversion into tests the prediction engine
 * already understands. Metrics:
 *  - Run fade: pace of the last two run laps vs the first two (same rule as 8 x 1 km intervals).
 *  - Cardiac drift: running efficiency (speed per heartbeat) of the last run laps vs the first.
 *  - Aerobic decoupling (Pa:HR): speed/HR ratio in the first vs second half of continuous moving
 *    data. Common coaching rule of thumb: under ~5% means good aerobic durability.
 *  - Run-after-station slowdown: each run lap that follows a station lap, against the first run.
 */
import type { FitActivity, FitLap } from './fit'
import { STATION_IDS, type StationId } from './standards'
import { emptyTest, type TestRecord } from './records'

export type LapRole = 'run' | 'rest' | 'ignore' | StationId

export interface FitAnalysis {
  runLaps: { lap: FitLap; paceSecPerKm: number; afterStation: StationId | null }[]
  fadePct: number | null
  cardiacDriftPct: number | null
  decouplingPct: number | null
  /** Run laps right after a station, slower than the first run by this much. */
  hybrid: { afterStation: StationId; paceSecPerKm: number; slowdownPct: number }[]
}

/** A lap looks like running if the watch says so, or it moves at running speed over a real distance. */
export function guessRoles(act: FitActivity): LapRole[] {
  const isRun = (l: FitLap) => {
    if (l.sport === 'running') return true
    const speed = l.avgSpeed ?? (l.distanceM && l.timerSec ? l.distanceM / l.timerSec : null)
    return !!l.distanceM && l.distanceM >= 400 && speed != null && speed >= 2.2 && speed <= 6.5
  }
  const roles: LapRole[] = act.laps.map((l) => (isRun(l) ? 'run' : 'rest'))
  // HYROX-style alternation (run, station, run, station...): label stations in race order
  const nonRun = roles.map((r, i) => (r === 'run' ? -1 : i)).filter((i) => i >= 0)
  const alternates = nonRun.length >= 2 && nonRun.length <= 8 && nonRun.every((i) => i > 0 && roles[i - 1] === 'run')
  if (alternates) nonRun.forEach((i, k) => (roles[i] = STATION_IDS[k]))
  return roles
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
  return { runLaps, fadePct, cardiacDriftPct, decouplingPct: decoupling(act), hybrid }
}

/** Pa:HR decoupling over moving samples (speed > 1.5 m/s, HR present). Needs 10+ minutes of data. */
export function decoupling(act: FitActivity): number | null {
  const pts = act.records.filter((r) => r.hr && r.hr > 60 && r.speed != null && r.speed > 1.5)
  if (pts.length < 600) return null
  const half = Math.floor(pts.length / 2)
  const ratio = (xs: typeof pts) => xs.reduce((a, r) => a + r.speed!, 0) / xs.reduce((a, r) => a + r.hr!, 0)
  return (ratio(pts.slice(0, half)) / ratio(pts.slice(half)) - 1) * 100
}

/**
 * Tests to save from an analysed activity. Plain run laps become an interval test (paces per km);
 * in a session with stations, each run straight after a station becomes a hybrid-run test instead.
 * Durability metrics ride along on the first saved test so the prediction can use them.
 */
export function fitToTests(act: FitActivity, a: FitAnalysis, fileName: string): TestRecord[] {
  const date = (act.startTime ?? new Date()).toISOString().slice(0, 10)
  const note = `From watch file ${fileName}`
  const out: TestRecord[] = []
  const fit = { fileName, decouplingPct: a.decouplingPct, cardiacDriftPct: a.cardiacDriftPct, fadePct: a.fadePct }
  const stationGaps = a.runLaps.some((r) => r.afterStation)
  if (a.runLaps.length >= 2 && !stationGaps) {
    const t = emptyTest('intervals', date)
    t.splitsSec = a.runLaps.map((r) => Math.round(r.paceSecPerKm))
    t.resultSec = Math.round(t.splitsSec.reduce((x, y) => x + y, 0) / t.splitsSec.length)
    t.avgHr = act.avgHr
    t.maxHr = act.maxHr
    t.fit = fit
    t.notes = `${note}. ${a.runLaps.length} run laps, paces normalised to per-km.`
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
