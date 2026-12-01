/**
 * Prediction snapshots and accuracy measurement.
 *
 * A snapshot freezes what the model predicted on a given day (finish, range, every segment, model
 * version, how much data it had). When a race result is logged, every earlier snapshot for the same
 * division is compared with it, so the error can be measured by how far ahead the prediction was made.
 */
import type { PredictionResult } from './prediction'
import type { PredictionSnapshot, RaceRecord } from './records'
import type { DivisionId } from './standards'
import { STATION_IDS } from './standards'
import { newId } from './records'
import type { TeamPrediction } from './team'

export interface SnapshotMeta {
  date: string
  divisionId: DivisionId
  modelVersion: string
  testCount: number
  raceCount: number
  auto: boolean
  label?: string
}

export function snapshotFromPrediction(p: PredictionResult, meta: SnapshotMeta): PredictionSnapshot {
  const r = p.realistic
  return {
    id: newId('pred'),
    date: meta.date,
    label: meta.label ?? (meta.auto ? 'Automatic' : `Prediction ${meta.date}`),
    divisionId: meta.divisionId,
    realisticSec: r.totals.totalSec,
    optimisticSec: p.optimisticSec,
    conservativeSec: p.conservativeSec,
    runSec: r.totals.runSec,
    stationSec: r.totals.stationSec,
    roxzoneSec: r.totals.roxzoneSec,
    auto: meta.auto,
    modelVersion: meta.modelVersion,
    dataQualityScore: p.dataQuality.score,
    testCount: meta.testCount,
    raceCount: meta.raceCount,
    segments: r.segments.map((s) => ({ key: s.key, p50: s.timeSec, p10: p.segmentRanges[s.key]?.p10 ?? s.timeSec, p90: p.segmentRanges[s.key]?.p90 ?? s.timeSec })),
  }
}

/**
 * Add an automatic snapshot: one per day at most (a later one the same day replaces it), and only
 * when the prediction changed by a second or more, or a week has passed since the last one.
 * Returns the same array when nothing needs saving.
 */
export function upsertAutoSnapshot(list: PredictionSnapshot[], snap: PredictionSnapshot): PredictionSnapshot[] {
  const autos = list.filter((s) => s.auto)
  const last = autos[autos.length - 1]
  if (last) {
    const same = Math.abs(last.realisticSec - snap.realisticSec) < 1 && last.divisionId === snap.divisionId && last.modelVersion === snap.modelVersion
    if (last.date === snap.date) {
      if (same) return list
      return list.map((s) => (s.id === last.id ? { ...snap, id: last.id } : s))
    }
    if (same && daysBetween(last.date, snap.date) < 7) return list
  }
  return [...list, snap]
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
}

export interface AccuracyPair {
  raceId: string
  raceName: string
  raceDate: string
  actualSec: number
  snapshotId: string
  snapshotDate: string
  daysOut: number
  predictedSec: number
  p10: number
  p90: number
  /** Predicted minus actual: positive = the model was too slow (pessimistic). */
  errorSec: number
  errorPct: number
  inRange: boolean
  modelVersion: string
}

export const HORIZONS = [
  { id: 'w1', label: 'Race week (1-7 days)', min: 1, max: 7 },
  { id: 'w4', label: '2-4 weeks out', min: 8, max: 28 },
  { id: 'm2', label: '1-2 months out', min: 29, max: 56 },
  { id: 'm6', label: '2-6 months out', min: 57, max: 183 },
] as const

/** Every snapshot made before a race (same division, up to ~6 months ahead) paired with its result. */
export function accuracyPairs(snapshots: PredictionSnapshot[], races: RaceRecord[]): AccuracyPair[] {
  const out: AccuracyPair[] = []
  for (const race of races) {
    if (!(race.totalSec > 0)) continue
    for (const s of snapshots) {
      if (s.divisionId !== race.divisionId) continue
      const daysOut = daysBetween(s.date, race.date)
      if (daysOut < 1 || daysOut > 183) continue
      const errorSec = s.realisticSec - race.totalSec
      out.push({
        raceId: race.id,
        raceName: race.name || race.date,
        raceDate: race.date,
        actualSec: race.totalSec,
        snapshotId: s.id,
        snapshotDate: s.date,
        daysOut,
        predictedSec: s.realisticSec,
        p10: s.optimisticSec,
        p90: s.conservativeSec,
        errorSec,
        errorPct: (errorSec / race.totalSec) * 100,
        inRange: race.totalSec >= s.optimisticSec && race.totalSec <= s.conservativeSec,
        modelVersion: s.modelVersion ?? 'unversioned',
      })
    }
  }
  return out
}

export interface ErrorSummary {
  n: number
  /** Mean absolute error (s). */
  maeSec: number
  /** Mean absolute error (% of actual). */
  mapePct: number
  /** Mean signed error (s): positive = predictions too slow on average. */
  biasSec: number
  /** Share of results inside the P10-P90 range (target about 0.8). */
  coverage: number
}

export function summarise(pairs: AccuracyPair[]): ErrorSummary {
  const n = pairs.length
  if (!n) return { n: 0, maeSec: 0, mapePct: 0, biasSec: 0, coverage: 0 }
  const mean = (f: (p: AccuracyPair) => number) => pairs.reduce((a, p) => a + f(p), 0) / n
  return { n, maeSec: mean((p) => Math.abs(p.errorSec)), mapePct: mean((p) => Math.abs(p.errorPct)), biasSec: mean((p) => p.errorSec), coverage: mean((p) => (p.inRange ? 1 : 0)) }
}

/** For each race, the last snapshot inside the window (or overall when no window). */
export function latestPerRace(pairs: AccuracyPair[], min = 1, max = 183): AccuracyPair[] {
  const best = new Map<string, AccuracyPair>()
  for (const p of pairs) {
    if (p.daysOut < min || p.daysOut > max) continue
    const cur = best.get(p.raceId)
    if (!cur || p.daysOut < cur.daysOut) best.set(p.raceId, p)
  }
  return [...best.values()].sort((a, b) => a.raceDate.localeCompare(b.raceDate))
}

export interface AccuracyReport {
  pairs: AccuracyPair[]
  /** Last prediction before each race. */
  latest: AccuracyPair[]
  overall: ErrorSummary
  byHorizon: { id: string; label: string; summary: ErrorSummary }[]
  byVersion: { version: string; summary: ErrorSummary }[]
  /** Mean predicted-minus-actual per segment, from races with full splits. */
  segmentBias: { key: string; n: number; biasSec: number }[]
}

export function accuracyReport(snapshots: PredictionSnapshot[], races: RaceRecord[]): AccuracyReport {
  const pairs = accuracyPairs(snapshots, races)
  const latest = latestPerRace(pairs)
  const byHorizon = HORIZONS.map((h) => ({ id: h.id, label: h.label, summary: summarise(latestPerRace(pairs, h.min, h.max)) }))
  const versions = [...new Set(pairs.map((p) => p.modelVersion))]
  const byVersion = versions.map((v) => ({ version: v, summary: summarise(latestPerRace(pairs.filter((p) => p.modelVersion === v))) }))

  const acc = new Map<string, { n: number; sum: number }>()
  for (const p of latest) {
    const race = races.find((r) => r.id === p.raceId)!
    const snap = snapshots.find((s) => s.id === p.snapshotId)!
    if (!snap.segments) continue
    const actual: Record<string, number | null | undefined> = {}
    race.runSplitsSec.forEach((x, i) => (actual[`run${i + 1}`] = x))
    for (const id of STATION_IDS) actual[id] = race.stationSplitsSec[id]
    for (const seg of snap.segments) {
      const a = actual[seg.key]
      if (!(a != null && a > 0)) continue
      const cur = acc.get(seg.key) ?? { n: 0, sum: 0 }
      acc.set(seg.key, { n: cur.n + 1, sum: cur.sum + (seg.p50 - a) })
    }
  }
  const segmentBias = [...acc.entries()].map(([key, v]) => ({ key, n: v.n, biasSec: v.sum / v.n }))
  return { pairs, latest, overall: summarise(latest), byHorizon, byVersion, segmentBias }
}

/** Snapshot of a doubles team prediction (segment ranges scaled from the team's overall range). */
export function snapshotFromTeam(t: TeamPrediction, meta: SnapshotMeta): PredictionSnapshot {
  const lo = t.optimisticSec / t.realisticSec
  const hi = t.conservativeSec / t.realisticSec
  const segs = t.result.segments.map((s) => {
    const p50 = s.kind === 'run' ? t.runs[s.index].teamSec : s.timeSec
    return { key: s.key, p50, p10: p50 * lo, p90: p50 * hi }
  })
  const runSec = t.runs.reduce((a, r) => a + r.teamSec, 0)
  return {
    id: newId('tpred'),
    date: meta.date,
    label: meta.label ?? (meta.auto ? 'Automatic' : `Team prediction ${meta.date}`),
    divisionId: meta.divisionId,
    realisticSec: t.realisticSec,
    optimisticSec: t.optimisticSec,
    conservativeSec: t.conservativeSec,
    runSec,
    stationSec: t.result.totals.stationSec,
    roxzoneSec: t.result.totals.roxzoneSec,
    auto: meta.auto,
    modelVersion: meta.modelVersion,
    testCount: meta.testCount,
    raceCount: meta.raceCount,
    segments: segs,
  }
}
