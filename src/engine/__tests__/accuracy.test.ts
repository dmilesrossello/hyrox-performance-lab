import { describe, expect, it } from 'vitest'
import { accuracyReport, snapshotFromPrediction, upsertAutoSnapshot } from '../accuracy'
import { predict } from '../prediction'
import { createPlan } from '../plan'
import type { PredictionSnapshot, RaceRecord } from '../records'

const snap = (date: string, realisticSec: number, extra: Partial<PredictionSnapshot> = {}): PredictionSnapshot => ({
  id: `s_${date}_${realisticSec}`, date, label: '', divisionId: 'menOpen', realisticSec, optimisticSec: realisticSec - 180, conservativeSec: realisticSec + 240,
  runSec: 0, stationSec: 0, roxzoneSec: 0, auto: true, modelVersion: '1.3', ...extra,
})
const race = (date: string, totalSec: number, extra: Partial<RaceRecord> = {}): RaceRecord => ({
  id: `r_${date}`, date, kind: 'race', name: `Race ${date}`, divisionId: 'menOpen', totalSec, runSplitsSec: [], stationSplitsSec: {}, roxzoneSec: null, notes: '', ...extra,
})

describe('prediction snapshots', () => {
  it('records model version, data and every segment with its range', () => {
    const p = predict(createPlan('menOpen'), [], [], { useCalibration: true, monteCarloRuns: 50, seed: 1, asOf: '2026-12-01' })
    const s = snapshotFromPrediction(p, { date: '2026-12-01', divisionId: 'menOpen', modelVersion: '1.3', testCount: 0, raceCount: 0, auto: true })
    expect(s.segments).toHaveLength(16)
    expect(s.segments![0].p10).toBeLessThanOrEqual(s.segments![0].p50)
    expect(s.modelVersion).toBe('1.3')
    expect(s.realisticSec).toBeCloseTo(p.realistic.totals.totalSec)
  })

  it('keeps one automatic snapshot per day and skips unchanged ones within a week', () => {
    let list: PredictionSnapshot[] = []
    list = upsertAutoSnapshot(list, snap('2026-12-01', 5000))
    expect(upsertAutoSnapshot(list, snap('2026-12-01', 5000))).toBe(list)
    list = upsertAutoSnapshot(list, snap('2026-12-01', 4990))
    expect(list).toHaveLength(1)
    expect(list[0].realisticSec).toBe(4990)
    expect(upsertAutoSnapshot(list, snap('2026-12-04', 4990))).toBe(list)
    expect(upsertAutoSnapshot(list, snap('2026-12-08', 4990))).toHaveLength(2)
    expect(upsertAutoSnapshot(list, snap('2026-12-02', 4950))).toHaveLength(2)
  })
})

describe('accuracy report', () => {
  it('compares the last prediction before each race, by horizon, with range coverage and bias', () => {
    const snaps = [snap('2027-01-01', 5100), snap('2027-02-20', 5050), snap('2027-03-14', 5020), snap('2027-03-25', 4900)]
    const races = [race('2027-03-21', 5000)]
    const rep = accuracyReport(snaps, races)
    // the snapshot after the race is ignored
    expect(rep.pairs).toHaveLength(3)
    expect(rep.latest[0].snapshotDate).toBe('2027-03-14')
    expect(rep.latest[0].daysOut).toBe(7)
    expect(rep.overall.maeSec).toBe(20)
    expect(rep.overall.biasSec).toBe(20)
    expect(rep.overall.coverage).toBe(1)
    const h = Object.fromEntries(rep.byHorizon.map((x) => [x.id, x.summary]))
    expect(h.w1.n).toBe(1)
    expect(h.w4.n).toBe(0)
    expect(h.m2.n).toBe(1) // 2027-02-20 is 29 days out
    expect(h.m6.n).toBe(1)
  })

  it('ignores other divisions and flags results outside the range', () => {
    const rep = accuracyReport([snap('2027-03-01', 5000), snap('2027-03-01', 4000, { id: 'other', divisionId: 'menPro' })], [race('2027-03-10', 5400)])
    expect(rep.pairs).toHaveLength(1)
    expect(rep.overall.coverage).toBe(0)
    expect(rep.overall.biasSec).toBe(-400)
  })

  it('measures segment bias from races with splits', () => {
    const s = snap('2027-03-01', 5000, { segments: [{ key: 'run1', p50: 270, p10: 260, p90: 280 }, { key: 'skierg', p50: 250, p10: 240, p90: 260 }] })
    const r = race('2027-03-10', 5050, { runSplitsSec: [280, null, null, null, null, null, null, null], stationSplitsSec: { skierg: 245 } })
    const rep = accuracyReport([s], [r])
    expect(Object.fromEntries(rep.segmentBias.map((b) => [b.key, b.biasSec]))).toEqual({ run1: -10, skierg: 5 })
  })
})
