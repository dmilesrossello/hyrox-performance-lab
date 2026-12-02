import { describe, expect, it } from 'vitest'
import { encodeFit, parseFit, type EncodeMessage } from '../fit'
import { analyseFit, guessRoles, watchOnlyRecord } from '../fitAnalysis'
import { analyseHeartRate, estimateHrMax, hrCostFactor, HR_MODEL } from '../heartRate'
import { createPlan } from '../plan'
import { predict, type PredictionOptions } from '../prediction'
import { evaluateRace } from '../race'
import { emptyTest, type FitMetrics, type TestRecord } from '../records'

const asOf = '2026-12-02'
const opts: PredictionOptions = { useCalibration: true, monteCarloRuns: 50, seed: 3, asOf }
const tt = (date = '2026-12-01'): TestRecord => ({ ...emptyTest('run_tt', date), distanceM: 5000, resultSec: 23 * 60 + 46 })
const watch = (date: string, fit: Partial<FitMetrics>, maxHr: number | null = 185): TestRecord => ({
  ...emptyTest('custom', date),
  customName: 'Watch: durability',
  maxHr,
  fit: { fileName: 'w.fit', decouplingPct: null, cardiacDriftPct: null, fadePct: null, hrMaxBpm: maxHr, ...fit },
})
const steady = (d: number, date = '2026-11-25') => watch(date, { decouplingPct: d, steadyHr: 150, steadyMin: 60, steadySpeedChangePct: 0 })
const total = (tests: TestRecord[], division: Parameters<typeof createPlan>[0] = 'menOpen') => predict(createPlan(division), tests, [], opts)

describe('heart-rate model', () => {
  it('uses the highest heart rate of the last year as HRmax', () => {
    expect(estimateHrMax([watch('2026-11-01', {}, 181), watch('2025-06-01', {}, 199)], asOf)).toBe(181)
    expect(estimateHrMax([tt()], asOf)).toBeNull()
  })

  it('weights heart-rate cost on the Banister curve around the HYROX average', () => {
    const avg = HR_MODEL.restingHr + HR_MODEL.referenceReserve * (185 - HR_MODEL.restingHr)
    expect(hrCostFactor(avg, 185).factor).toBeCloseTo(1, 6)
    expect(hrCostFactor(182, 185).factor).toBeGreaterThan(1.1)
    expect(hrCostFactor(150, 185).factor).toBeLessThan(0.9)
    expect(hrCostFactor(250, 185).factor).toBe(HR_MODEL.costLimits[1])
  })

  it('changes nothing without watch files', () => {
    const p = total([tt()])
    expect(p.heartRate.effectSec.total).toBe(0)
    expect(p.plan.athlete.runDurability).toBeUndefined()
    expect(p.plan.athlete.systemicLoadFactor).toBeUndefined()
  })

  it('makes decoupling move the finish by minutes, not seconds, and in the right direction', () => {
    const at = (d: number) => total([tt(), steady(d)]).realistic.totals.totalSec
    const typical = at(5)
    expect(at(5)).toBeCloseTo(total([tt()]).realistic.totals.totalSec, 6)
    expect(at(0)).toBeLessThan(typical)
    expect(at(10)).toBeGreaterThan(typical)
    const spread = at(20) - at(0)
    expect(spread).toBeGreaterThan(120) // was 41-55 s before v1.6
    expect(spread).toBeLessThan(300) // bounded: a proxy, not a measurement of race fatigue
    // late runs feel durability most
    const runs = total([tt(), steady(20)]).realistic.runs
    const base = total([tt()]).realistic.runs
    expect(runs[7].timeSec - base[7].timeSec).toBeGreaterThan(runs[1].timeSec - base[1].timeSec)
  })

  it('down-weights decoupling from an unsteady or high-intensity effort', () => {
    const fair = analyseHeartRate([steady(15)], asOf, null).durability!.decouplingPct
    const mixed = analyseHeartRate([steady(15, '2026-11-25'), watch('2026-11-26', { decouplingPct: -8, steadyHr: 150, steadyMin: 30, steadySpeedChangePct: 9 })], asOf, null).durability!
    // a negative-split tempo run does not dilute the steady run's 15%
    expect(mixed.decouplingPct).toBeCloseTo(fair, 6)
    expect(mixed.n).toBe(1)
    // on its own it still counts, at reduced weight
    expect(analyseHeartRate([watch('2026-11-26', { decouplingPct: -8, steadyHr: 150, steadyMin: 30, steadySpeedChangePct: 9 })], asOf, null).durability!.decouplingPct).toBe(-5)
  })

  it('lets direct evidence of run fatigue outweigh the decoupling proxy', () => {
    const hybrid = { ...emptyTest('hybrid_run', '2026-11-20'), afterStationId: 'sledPush' as const, resultSec: 300 }
    const proxyOnly = total([tt(), steady(20)]).plan.athlete.runDurability!
    const withHybrid = total([tt(), steady(20), hybrid]).plan.athlete.runDurability!
    expect(withHybrid).toBeGreaterThan(1)
    expect(withHybrid).toBeLessThan(proxyOnly)
  })

  it('makes stations done near max heart rate cost more than controlled ones', () => {
    const st = (hr: number) =>
      watch('2026-11-25', {
        stationHr: { skierg: hr, sledPush: hr, sledPull: hr, burpeeBroadJump: hr, row: hr, farmersCarry: hr, sandbagLunges: hr, wallBalls: hr },
        runHr: [hr - 15, hr, hr, hr, hr, hr, hr, hr],
      })
    const hard = total([tt(), st(182)])
    const easy = total([tt(), st(158)])
    expect(hard.plan.athlete.systemicLoadFactor!.wallBalls).toBeGreaterThan(1)
    expect(easy.plan.athlete.systemicLoadFactor!.wallBalls).toBeLessThan(1)
    expect(hard.realistic.totals.totalSec).toBeGreaterThan(easy.realistic.totals.totalSec)
    expect(hard.heartRate.effectSec.cost).toBeGreaterThan(0)
  })

  it('clears fatigue faster with faster heart-rate recovery', () => {
    const rec = (bpm: number) => total([tt(), watch('2026-11-25', { hrRecoveryBpm: bpm, hrRecoveryCount: 6 })])
    expect(rec(45).plan.athlete.hrRecovery).toBeGreaterThan(1)
    expect(rec(45).realistic.totals.totalSec).toBeLessThan(rec(15).realistic.totals.totalSec)
  })

  it('nudges an old running test toward recent aerobic fitness, at most 3%', () => {
    const ef = (date: string, e: number) => watch(date, { efficiency: e, steadyHr: 150, steadyMin: 40, decouplingPct: 5, steadySpeedChangePct: 0 })
    const old = tt('2026-10-01')
    const fitter = total([old, ef('2026-10-03', 1.0), ef('2026-11-28', 1.1)])
    const same = total([old, ef('2026-10-03', 1.0), ef('2026-11-28', 1.0)])
    expect(fitter.heartRate.trend!.changePct).toBeCloseTo(10, 6)
    expect(fitter.running.freshPaceSec / same.running.freshPaceSec).toBeCloseTo(0.97, 6)
    expect(fitter.heartRate.effectSec.trend).toBeLessThan(0)
    // a recent running test needs no trend
    expect(total([tt(), ef('2026-11-28', 1.1)]).heartRate.trend).toBeNull()
  })

  it('reports effects that add up to switching heart rate off', () => {
    const p = total([tt(), steady(14), watch('2026-11-20', { stationHr: { wallBalls: 183, sledPush: 181 }, runHr: [160, 178, 180], hrRecoveryBpm: 20, hrRecoveryCount: 4 })])
    const off = createPlan('menOpen')
    const plain = predict(off, [tt()], [], opts).realistic.totals.totalSec
    // the durability endurance factor is the only signal that also feeds other parts; total still matches
    expect(p.realistic.totals.totalSec - p.heartRate.effectSec.total).toBeCloseTo(plain, 0)
    const { durability, cost, recovery, trend, total: all } = p.heartRate.effectSec
    expect(Math.abs(durability + cost + recovery + trend - all)).toBeLessThan(15)
  })

  it('old saved plans without heart-rate fields evaluate as before', () => {
    const plan = createPlan('menOpen')
    const before = evaluateRace(plan).totals.totalSec
    plan.athlete = { ...plan.athlete, runDurability: 1, systemicLoadFactor: {}, hrRecovery: 1 }
    expect(evaluateRace(plan).totals.totalSec).toBe(before)
  })
})

/** Synthetic activity with 1 Hz records: laps of (distance m, seconds) and per-second HR / speed. */
function fitWith(laps: { d: number; s: number }[], rec: (t: number) => { hr: number; speed: number }): ArrayBuffer {
  const msgs: EncodeMessage[] = []
  const start = 1_000_000_000
  const dur = laps.reduce((a, l) => a + l.s, 0)
  msgs.push({ global: 18, fields: [{ num: 2, type: 'u32', value: start }, { num: 5, type: 'u8', value: 1 }, { num: 7, type: 'u32', value: dur * 1000 }] })
  for (let i = 0; i < dur; i++) {
    const r = rec(i)
    msgs.push({ global: 20, fields: [{ num: 253, type: 'u32', value: start + i }, { num: 3, type: 'u8', value: r.hr }, { num: 6, type: 'u16', value: r.speed * 1000 }] })
  }
  let t = start
  for (const l of laps) {
    msgs.push({ global: 19, fields: [{ num: 2, type: 'u32', value: t }, { num: 7, type: 'u32', value: l.s * 1000 }, { num: 8, type: 'u32', value: l.s * 1000 }, { num: 9, type: 'u32', value: l.d ? l.d * 100 : null }] })
    t += l.s
  }
  return encodeFit(msgs)
}

describe('heart-rate data from watch files', () => {
  it('reads steady HR, efficiency and HRmax from a continuous run and keeps them as a watch record', () => {
    // 40 min at 3 m/s, HR drifting from 145 to 155
    const act = parseFit(fitWith([{ d: 7200, s: 2400 }], (t) => ({ hr: 145 + Math.round((10 * t) / 2400), speed: 3 })))
    const roles = guessRoles(act)
    const a = analyseFit(act, roles)
    expect(a.hrMaxBpm).toBe(155)
    expect(a.steadyHr!).toBeCloseTo(150, 0)
    expect(a.steadyMin!).toBeCloseTo(40, 0)
    expect(a.steadySpeedChangePct!).toBeCloseTo(0, 6)
    expect(a.efficiency!).toBeCloseTo((3 * 60) / a.steadyHr!, 6)
    expect(a.decouplingPct!).toBeGreaterThan(3)
    const rec = watchOnlyRecord(act, a, 'steady.fit')
    expect(rec.category).toBe('custom')
    expect(rec.fit?.efficiency).toBe(a.efficiency)
    expect(rec.fit?.steadyHr).toBe(a.steadyHr)
  })

  it('measures heart-rate recovery in the first 60 s of rest after hard reps', () => {
    // 3 x (1 km hard at 180 bpm, 400 m jog recovery in 160 s, HR dropping 0.5 bpm/s)
    const laps = [{ d: 1000, s: 240 }, { d: 400, s: 160 }, { d: 1000, s: 240 }, { d: 400, s: 160 }, { d: 1000, s: 240 }]
    const act = parseFit(
      fitWith(laps, (t) => {
        const k = t % 400
        return k < 240 ? { hr: 180, speed: 4.2 } : { hr: Math.round(180 - 0.5 * Math.min(k - 240, 60)), speed: 2.5 }
      }),
    )
    const roles = guessRoles(act)
    expect(roles.filter((r) => r === 'rest')).toHaveLength(2)
    const a = analyseFit(act, roles)
    expect(a.hrRecoveryCount).toBe(2)
    expect(a.hrRecoveryBpm!).toBeCloseTo(30, 0)
    expect(a.efficiency).toBeNull() // not a continuous run
  })
})
