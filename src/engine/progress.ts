/**
 * Progress over time.
 *
 * The predicted finish is replayed for every day on which a test or race was logged, using only the
 * data that existed on that day (and that day as "today" for test ageing). It always uses the current
 * model settings, so the line shows how the athlete changed, not how the model changed. Saved
 * snapshots (accuracy study) are the record of what the app actually said at the time.
 */
import type { RacePlan, RoxzoneInput } from './model'
import { predict, type PredictionResult } from './prediction'
import { testKey, testLabel, type RaceRecord, type TestRecord } from './records'
import type { StationId } from './standards'
import { predictTeam, type TeamSettings } from './team'

export interface ProgressPoint {
  date: string
  realisticSec: number
  optimisticSec: number
  conservativeSec: number
  testCount: number
  raceCount: number
}

export interface ReplayInput {
  base: RacePlan
  tests: TestRecord[]
  races: RaceRecord[]
  useCalibration: boolean
}

/** Replays use fewer simulated races than the live prediction to stay fast; the range is a guide. */
export const PROGRESS_MONTE_CARLO_RUNS = 120
/** At most this many replay points (the most recent days are kept). */
export const PROGRESS_MAX_POINTS = 40

/** Sorted unique days on which data was added, most recent PROGRESS_MAX_POINTS kept. */
export function progressDates(tests: TestRecord[], races: RaceRecord[]): string[] {
  const days = [...new Set([...tests.map((t) => t.date), ...races.map((r) => r.date)])].filter(Boolean).sort()
  return days.slice(-PROGRESS_MAX_POINTS)
}

/** Prediction using only what was logged on or before `date`. */
export function predictAsOf(input: ReplayInput, date: string): PredictionResult {
  return predict(
    input.base,
    input.tests.filter((t) => t.date <= date),
    input.races.filter((r) => r.date <= date),
    { useCalibration: input.useCalibration, monteCarloRuns: PROGRESS_MONTE_CARLO_RUNS, seed: 42, asOf: date },
  )
}

function point(date: string, p: PredictionResult, input: ReplayInput): ProgressPoint {
  return {
    date,
    realisticSec: p.realistic.totals.totalSec,
    optimisticSec: p.optimisticSec,
    conservativeSec: p.conservativeSec,
    testCount: input.tests.filter((t) => t.date <= date).length,
    raceCount: input.races.filter((r) => r.date <= date).length,
  }
}

/** One athlete's predicted finish on each day data was logged. */
export function replayProgress(input: ReplayInput, dates = progressDates(input.tests, input.races)): ProgressPoint[] {
  return dates.map((d) => point(d, predictAsOf(input, d), input))
}

/** Doubles team: both partners replayed to the same day, then combined with the team model. */
export function replayTeamProgress(a: ReplayInput & { name: string }, b: ReplayInput & { name: string }, team: TeamSettings, roxzone: RoxzoneInput): ProgressPoint[] {
  const dates = progressDates([...a.tests, ...b.tests], [...a.races, ...b.races])
  return dates.map((d) => {
    const pa = predictAsOf(a, d)
    const pb = predictAsOf(b, d)
    const member = (name: string, p: PredictionResult) => ({ name, plan: p.plan, realisticSec: p.realistic.totals.totalSec, optimisticSec: p.optimisticSec, conservativeSec: p.conservativeSec })
    const t = predictTeam(member(a.name, pa), member(b.name, pb), { ...team, roxzone: team.roxzone ?? roxzone })
    return {
      date: d,
      realisticSec: t.realisticSec,
      optimisticSec: t.optimisticSec,
      conservativeSec: t.conservativeSec,
      testCount: [...a.tests, ...b.tests].filter((x) => x.date <= d).length,
      raceCount: [...a.races, ...b.races].filter((x) => x.date <= d).length,
    }
  })
}

export interface ProgressSummary {
  firstSec: number
  latestSec: number
  /** latest - first (negative = faster). */
  changeSec: number
  firstDate: string
  latestDate: string
}

export function summariseProgress(points: ProgressPoint[]): ProgressSummary | null {
  if (points.length < 2) return null
  const f = points[0]
  const l = points[points.length - 1]
  return { firstSec: f.realisticSec, latestSec: l.realisticSec, changeSec: l.realisticSec - f.realisticSec, firstDate: f.date, latestDate: l.date }
}

export interface TestTrend {
  key: string
  label: string
  points: { date: string; sec: number }[]
  firstSec: number
  latestSec: number
  /** (latest - first) / first; negative = faster. */
  changePct: number
  latestDate: string
}

/**
 * Tests logged at least twice, grouped like the history chart on the Tests page (same kind, distance
 * or station). Sorted by most recently tested, then by how often. Results are times: lower is better.
 */
export function testTrends(tests: TestRecord[], stationName: (id: StationId) => string, limit = 4): TestTrend[] {
  const groups = new Map<string, TestRecord[]>()
  for (const t of tests) {
    if (!(t.resultSec > 0)) continue
    const k = testKey(t)
    groups.set(k, [...(groups.get(k) ?? []), t])
  }
  const out: TestTrend[] = []
  for (const [key, list] of groups) {
    if (list.length < 2) continue
    const pts = [...list].sort((a, b) => a.date.localeCompare(b.date)).map((t) => ({ date: t.date, sec: t.resultSec }))
    const first = pts[0].sec
    const latest = pts[pts.length - 1].sec
    out.push({ key, label: testLabel(list[0], stationName), points: pts, firstSec: first, latestSec: latest, changePct: (latest - first) / first, latestDate: pts[pts.length - 1].date })
  }
  out.sort((a, b) => b.latestDate.localeCompare(a.latestDate) || b.points.length - a.points.length)
  return out.slice(0, limit)
}
