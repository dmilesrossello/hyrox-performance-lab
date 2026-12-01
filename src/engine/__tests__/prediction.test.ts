import { describe, expect, it } from 'vitest'
import { createPlan } from '../plan'
import { evaluateRace } from '../race'
import {
  buildPlanFromTests,
  calibrateWithRaces,
  fitRiegel,
  normaliseStationTest,
  predict,
  riegel,
  type PredictionOptions,
} from '../prediction'
import { emptyTest, type RaceRecord, type TestRecord } from '../records'
import { DIVISIONS, STATION_IDS } from '../standards'
import { DEFAULT_MODEL } from '../model'

const asOf = '2026-12-01'
const opts: PredictionOptions = { useCalibration: true, monteCarloRuns: 200, seed: 7, asOf }

function t(partial: Partial<TestRecord> & Pick<TestRecord, 'category' | 'resultSec'>): TestRecord {
  return { ...emptyTest(partial.category, '2026-11-20'), ...partial }
}

/** The worked example from the product brief. */
const briefTests: TestRecord[] = [
  t({ category: 'run_tt', distanceM: 5000, resultSec: 22 * 60 }),
  t({ category: 'run_tt', distanceM: 1000, resultSec: 240 }),
  t({ category: 'station', stationId: 'skierg', distanceM: 1000, resultSec: 255 }),
  t({ category: 'station', stationId: 'row', distanceM: 1000, resultSec: 230 }),
  t({ category: 'station', stationId: 'wallBalls', reps: 100, loadKg: 6, resultSec: 270 }),
]

describe('Riegel running model', () => {
  it('recovers a known exponent', () => {
    const b = 1.07
    const pts = [1000, 5000, 10000].map((d) => ({ distanceM: d, timeSec: 200 * Math.pow(d / 1000, b) }))
    const fit = fitRiegel(pts)!
    expect(fit.b).toBeCloseTo(b, 6)
    expect(fit.a * Math.pow(1000, fit.b)).toBeCloseTo(200, 6)
  })

  it('needs two distinct distances', () => {
    expect(fitRiegel([{ distanceM: 5000, timeSec: 1300 }])).toBeNull()
    expect(fitRiegel([{ distanceM: 5000, timeSec: 1300 }, { distanceM: 5000, timeSec: 1290 }])).toBeNull()
  })

  it('riegel() extrapolates with the exponent', () => {
    expect(riegel(1320, 5000, 10000, 1.06)).toBeCloseTo(1320 * Math.pow(2, 1.06))
  })
})

describe('prediction engine', () => {
  it('does not convert a 5 km time one-to-one into HYROX run pace', () => {
    const { running } = buildPlanFromTests(createPlan('menOpen'), briefTests, asOf)
    const fiveKPace = (22 * 60) / 5
    expect(running.freshPaceSec).toBeGreaterThan(fiveKPace)
    expect(running.riegelFitted).toBe(true)
    // 4:00 1 km + 22:00 5 km => b = ln(1320/240)/ln(5) = 1.059
    expect(running.riegelExponent).toBeCloseTo(Math.log(1320 / 240) / Math.log(5), 6)
    expect(running.enduranceFactor).toBeCloseTo((running.riegelExponent - 1) / 0.06, 6)
    // 10 km-equivalent pace: 1320 s * 2^1.059 / 10
    expect(running.freshPaceSec).toBeCloseTo((1320 * Math.pow(2, running.riegelExponent)) / 10, 0)
  })

  it('uses tested station times and keeps manual values for untested stations', () => {
    const base = createPlan('menOpen')
    const { plan, stations } = buildPlanFromTests(base, briefTests, asOf)
    expect(plan.stations.skierg.baseSec).toBe(255)
    expect(stations.skierg.source).toBe('test')
    expect(stations.sledPush.source).toBe('manual')
    expect(plan.stations.sledPush.baseSec).toBe(base.stations.sledPush.baseSec)
  })

  it('uses the most recent test of each kind', () => {
    const tests = [
      t({ category: 'station', stationId: 'row', distanceM: 1000, resultSec: 260, date: '2026-01-01' }),
      t({ category: 'station', stationId: 'row', distanceM: 1000, resultSec: 225, date: '2026-11-01' }),
    ]
    expect(buildPlanFromTests(createPlan('menOpen'), tests, asOf).plan.stations.row.baseSec).toBe(225)
  })

  it('normalises station tests to race load, distance and freshness', () => {
    const model = DEFAULT_MODEL
    const d = DIVISIONS.menOpen
    const half = t({ category: 'station', stationId: 'sledPush', distanceM: 25, loadKg: 152, resultSec: 80 })
    expect(normaliseStationTest(half, d, model)).toBeCloseTo(160)
    const light = t({ category: 'station', stationId: 'sledPush', distanceM: 50, loadKg: 76, resultSec: 100 })
    expect(normaliseStationTest(light, d, model)).toBeCloseTo(200)
    const tired = t({ category: 'station', stationId: 'row', distanceM: 1000, resultSec: 252, condition: 'fatigued' })
    expect(normaliseStationTest(tired, d, model)).toBeCloseTo(240)
  })

  it('blends interval sessions and measures their decay', () => {
    const tests = [t({ category: 'intervals', resultSec: 0, splitsSec: [250, 250, 252, 254, 256, 258, 262, 264] })]
    const { running } = buildPlanFromTests(createPlan('menOpen'), tests, asOf)
    expect(running.intervalDecayPct).toBeCloseTo((263 / 250 - 1) * 100, 5)
    const avg = [250, 250, 252, 254, 256, 258, 262, 264].reduce((a, b) => a + b) / 8
    expect(running.freshPaceSec).toBeCloseTo(avg * 1.05)
  })

  it('hybrid runs personalise transition fatigue', () => {
    const fresh = t({ category: 'run_tt', distanceM: 1000, resultSec: 240 })
    const plain = predict(createPlan('menOpen'), [fresh], [], opts)
    const pace = plain.running.freshPaceSec
    // athlete who suffers far more than the model expects after the sled push
    const hybrid = t({ category: 'hybrid_run', afterStationId: 'sledPush', distanceM: 1000, resultSec: pace * 1.3 })
    const pers = predict(createPlan('menOpen'), [fresh, hybrid], [], opts)
    expect(pers.hybrid).toHaveLength(1)
    expect(pers.hybrid[0].factor).toBeGreaterThan(1)
    expect(pers.realistic.runs[2].timeSec).toBeGreaterThan(plain.realistic.runs[2].timeSec)
  })

  it('produces ordered optimistic <= realistic-ish <= conservative predictions', () => {
    const p = predict(createPlan('menOpen'), briefTests, [], opts)
    expect(p.optimisticSec).toBeLessThan(p.conservativeSec)
    expect(p.realistic.totals.totalSec).toBeGreaterThan(p.percentiles.p5)
    expect(p.realistic.totals.totalSec).toBeLessThan(p.percentiles.p95)
    expect(p.percentiles.p10).toBeLessThanOrEqual(p.percentiles.p50)
    expect(Object.keys(p.segmentRanges)).toHaveLength(16)
  })

  it('is reproducible for a fixed seed', () => {
    const a = predict(createPlan('menOpen'), briefTests, [], opts)
    const b = predict(createPlan('menOpen'), briefTests, [], opts)
    expect(a.optimisticSec).toBe(b.optimisticSec)
    expect(a.conservativeSec).toBe(b.conservativeSec)
  })

  it('more data narrows the confidence range', () => {
    const sparse = predict(createPlan('menOpen'), [briefTests[0]], [], opts)
    const allStations = STATION_IDS.map((id) => t({ category: 'station', stationId: id, resultSec: 200 }))
    const rich = predict(createPlan('menOpen'), [...briefTests, ...allStations], [], opts)
    const w = (p: typeof sparse) => p.percentiles.p90 - p.percentiles.p10
    expect(w(rich)).toBeLessThan(w(sparse))
    expect(rich.dataQuality.score).toBeGreaterThan(sparse.dataQuality.score)
  })
})

describe('race calibration', () => {
  const basePlan = buildPlanFromTests(createPlan('menOpen'), briefTests, asOf).plan
  const predicted = evaluateRace(basePlan)

  it('does nothing without races', () => {
    const { calibration } = calibrateWithRaces(basePlan, [], asOf)
    expect(calibration.applied).toBe(false)
  })

  it('moves the prediction toward an actual result (with shrinkage)', () => {
    const slower = predicted.totals.totalSec * 1.1
    const race: RaceRecord = { id: 'r', date: '2026-11-15', kind: 'race', name: 'x', divisionId: 'menOpen', totalSec: slower, runSplitsSec: [], stationSplitsSec: {}, roxzoneSec: null, notes: '' }
    const { plan, calibration } = calibrateWithRaces(basePlan, [race], asOf)
    const after = evaluateRace(plan).totals.totalSec
    expect(calibration.n).toBe(1)
    expect(after).toBeGreaterThan(predicted.totals.totalSec)
    expect(after).toBeLessThan(slower)
  })

  it('calibrates running, stations and roxzone separately when splits exist', () => {
    const runSplits = predicted.runs.map((r) => r.timeSec * 0.95)
    const stationSplits = Object.fromEntries(predicted.stations.map((s) => [s.stationId!, s.timeSec * 1.2]))
    const race: RaceRecord = {
      id: 'r', date: '2026-11-15', kind: 'race', name: 'x', divisionId: 'menOpen',
      totalSec: 0, runSplitsSec: runSplits, stationSplitsSec: stationSplits, roxzoneSec: predicted.totals.roxzoneSec, notes: '',
    }
    race.totalSec = runSplits.reduce((a, b) => a + b) + Object.values(stationSplits).reduce((a, b) => a + b) + predicted.totals.roxzoneSec
    const { calibration } = calibrateWithRaces(basePlan, [race], asOf)
    expect(calibration.runFactor).toBeLessThan(1)
    expect(calibration.stationFactor).toBeGreaterThan(1)
    expect(calibration.roxzoneFactor).toBeCloseTo(1, 1)
  })
})
