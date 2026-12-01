import { describe, expect, it } from 'vitest'
import { createPlan, clonePlan } from '../plan'
import { evaluateRace } from '../race'
import { compareScenarios } from '../scenarios'
import { analyseTarget, solveLever } from '../target'
import { improveRunning, improveEverything } from '../levers'
import { fatigueCosts, improvementOpportunities, weaknessProfile, runDecayProfile } from '../analytics'
import { BUILTIN_DATASET, benchmarksFor, validateDataset, mergeDatasets } from '../benchmarks'

describe('scenario comparison', () => {
  it('reports deltas in seconds and percent, biggest improvements first', () => {
    const a = createPlan('menOpen')
    const b = clonePlan(a)
    b.controls.stationDeltaSec.sledPush = -30
    const c = compareScenarios(a, b)
    expect(c.totalDeltaSec).toBeLessThan(-30) // includes fatigue knock-on
    expect(c.totalDeltaPct).toBeCloseTo((c.totalDeltaSec / c.a.totals.totalSec) * 100)
    expect(c.segments[0].key).toBe('sledPush')
    expect(c.runDeltaSec).toBeLessThan(0)
  })

  it('answers "improve running by 10 s/km": saving > 80 s', () => {
    const a = createPlan('menOpen')
    const b = clonePlan(a)
    b.controls.runPaceDeltaSec = -10
    const c = compareScenarios(a, b)
    expect(c.runDeltaSec).toBeLessThan(-80)
    // shorter running time = slightly less accumulated fatigue, so stations get marginally faster
    expect(c.stationDeltaSec).toBeLessThanOrEqual(0)
    expect(c.stationDeltaSec).toBeGreaterThan(-10)
  })

  it('identical plans compare to zero', () => {
    const a = createPlan('womenPro')
    expect(compareScenarios(a, clonePlan(a)).totalDeltaSec).toBe(0)
  })
})

describe('target time calculator', () => {
  const plan = createPlan('menOpen')
  const current = evaluateRace(plan).totals.totalSec

  it('solves a lever to hit the target within tolerance', () => {
    const target = current - 300
    const s = solveLever(plan, target, improveEverything)
    expect(s.x).not.toBeNull()
    expect(s.result.totals.totalSec).toBeLessThanOrEqual(target + 0.01)
    expect(s.result.totals.totalSec).toBeGreaterThan(target - 3)
  })

  it('returns x = 0 when already faster than target', () => {
    expect(solveLever(plan, current + 60, improveRunning).x).toBe(0)
  })

  it('returns null when unreachable', () => {
    expect(solveLever(plan, 600, improveRunning).x).toBeNull()
  })

  it('stations-only needs a larger % than balanced', () => {
    const a = analyseTarget(plan, current - 300)
    const balanced = a.strategies.find((s) => s.id === 'balanced')!.x!
    const stations = a.strategies.find((s) => s.id === 'stations')!.x!
    expect(stations).toBeGreaterThan(balanced)
    expect(a.gapSec).toBeCloseTo(300)
    expect(a.achieved).toBe(false)
  })

  it('combinations trade running for stations', () => {
    const a = analyseTarget(plan, current - 240)
    const pcts = a.combos.filter((c) => c.stationPct != null).map((c) => c.stationPct!)
    for (let i = 1; i < pcts.length; i++) expect(pcts[i]).toBeLessThanOrEqual(pcts[i - 1] + 1e-6)
    expect(a.combos[0].stationPct).toBeGreaterThan(0)
  })

  it('reports required segment times summing to the target', () => {
    const a = analyseTarget(plan, current - 200)
    expect(a.required.totals.totalSec).toBeLessThanOrEqual(current - 200 + 0.01)
    expect(a.segmentGaps).toHaveLength(17)
  })
})

describe('analytics', () => {
  const plan = createPlan('menOpen')

  it('improvement opportunities include fatigue knock-on', () => {
    const ops = improvementOpportunities(plan)
    expect(ops).toHaveLength(10)
    const push = ops.find((o) => o.key === 'sledPush')!
    expect(push.savingPerMinuteSec).toBeGreaterThan(60)
    const rox = ops.find((o) => o.key === 'roxzone')!
    expect(rox.savingPerMinuteSec).toBeCloseTo(60, 0)
    // sorted descending
    for (let i = 1; i < ops.length; i++) expect(ops[i].savingPerMinuteSec).toBeLessThanOrEqual(ops[i - 1].savingPerMinuteSec)
  })

  it('wall balls (last station) causes no downstream fatigue cost', () => {
    const costs = fatigueCosts(plan)
    expect(costs.find((c) => c.stationId === 'wallBalls')!.downstreamSec).toBeCloseTo(0)
    expect(costs.find((c) => c.stationId === 'sledPush')!.downstreamSec).toBeGreaterThan(0)
  })

  it('weakness profile attaches benchmarks only where they exist', () => {
    const r = evaluateRace(plan)
    const w = weaknessProfile(plan, r, benchmarksFor(BUILTIN_DATASET, 'menOpen'))
    expect(w).toHaveLength(17)
    expect(w.every((x) => x.benchmarkSec == null)).toBe(true) // no per-segment menOpen benchmark is built in
    const custom = weaknessProfile(plan, r, [{ sourceId: 'x', divisionId: 'menOpen', ageGroup: null, metric: 'sledPush', valueSec: 150, statistic: 'median', percentile: 50, label: 'x' }])
    expect(custom.find((x) => x.key === 'sledPush')!.gapSec).toBeCloseTo(r.stations[1].timeSec - 150)
  })

  it('run decay profile starts at 0%', () => {
    const d = runDecayProfile(evaluateRace(plan))
    expect(d[0].vsRun1Pct).toBe(0)
    expect(d).toHaveLength(8)
  })
})

describe('benchmark database', () => {
  it('only contains sourced entries', () => {
    const ids = new Set(BUILTIN_DATASET.sources.map((s) => s.id))
    BUILTIN_DATASET.entries.forEach((e) => expect(ids.has(e.sourceId)).toBe(true))
    BUILTIN_DATASET.sources.forEach((s) => expect(s.url).toMatch(/^https:\/\//))
  })

  it('looks up the division total', () => {
    const b = benchmarksFor(BUILTIN_DATASET, 'menOpen')
    expect(b.find((e) => e.metric === 'total')!.valueSec).toBe(3600 + 27 * 60 + 56)
  })

  it('validates and merges imported datasets', () => {
    const ds = validateDataset({
      sources: [{ id: 'mine', name: 'Mine', kind: 'official' }],
      entries: [{ sourceId: 'mine', divisionId: 'menOpen', metric: 'sledPush', valueSec: 170, percentile: 50 }],
    })
    const merged = mergeDatasets(BUILTIN_DATASET, ds)
    expect(benchmarksFor(merged, 'menOpen').find((e) => e.metric === 'sledPush')!.valueSec).toBe(170)
    expect(() => validateDataset({ sources: [], entries: [{ sourceId: 'nope', metric: 'x', valueSec: 1 }] })).toThrow(/unknown sourceId/)
    expect(() => validateDataset({ sources: [{ id: 'a', name: 'A', kind: 'made-up' }], entries: [] })).toThrow(/kind/)
    expect(() => validateDataset('nope')).toThrow()
  })
})

import { linkPlanToPrediction } from '../plan'

describe('calculator linked to tests', () => {
  it('takes fitness from the prediction and keeps the athlete\'s race settings', () => {
    const user = createPlan('menOpen')
    user.controls.stationDeltaSec.sledPush = -30
    user.stations.wallBalls.breaks = 3
    user.runs[2].overrideSec = 300
    user.athlete.recoveryCapacity = 1.4
    const pred = createPlan('menOpen', { runPaceSec: 250, stationBases: { skierg: 240 } })
    pred.athlete.fatigueSensitivity = 1.2
    const linked = linkPlanToPrediction(user, pred)
    expect(linked.runs[0].basePaceSec).toBe(250)
    expect(linked.stations.skierg.baseSec).toBe(240)
    expect(linked.athlete.fatigueSensitivity).toBe(1.2)
    expect(linked.athlete.recoveryCapacity).toBe(1.4)
    expect(linked.controls.stationDeltaSec.sledPush).toBe(-30)
    expect(linked.stations.wallBalls.breaks).toBe(3)
    expect(linked.runs[2].overrideSec).toBe(300)
    // a faster test result makes the linked calculator faster
    expect(evaluateRace(linked).totals.totalSec).toBeLessThan(evaluateRace(user).totals.totalSec)
  })
})
