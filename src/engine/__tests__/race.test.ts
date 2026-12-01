import { describe, expect, it } from 'vitest'
import { createPlan, changeDivision, DEFAULT_ROXZONE } from '../plan'
import { evaluateRace, isolatedTransitionSlowdownPct, scaledStationBase } from '../race'
import { DIVISIONS, RACE_ORDER, STATION_IDS } from '../standards'
import type { RacePlan } from '../model'

/** A plan with fatigue switched off, so totals are exactly predictable. */
function flatPlan(): RacePlan {
  const p = createPlan('menOpen', { runPaceSec: 300 })
  p.controls.globalFatigue = 0
  for (const id of STATION_IDS) p.stations[id].baseSec = 200
  p.roxzone = { ...DEFAULT_ROXZONE, entrySec: 10, exitSec: 10, transitionSec: 5, congestionSec: 20 }
  return p
}

describe('race structure', () => {
  it('has 8 runs and 8 stations in the official order', () => {
    expect(RACE_ORDER).toHaveLength(16)
    expect(RACE_ORDER.filter((s) => s.kind === 'run')).toHaveLength(8)
    expect(STATION_IDS).toEqual(['skierg', 'sledPush', 'sledPull', 'burpeeBroadJump', 'row', 'farmersCarry', 'sandbagLunges', 'wallBalls'])
    const r = evaluateRace(createPlan('menOpen'))
    expect(r.segments.map((s) => s.name)).toEqual([
      'Run 1', 'SkiErg', 'Run 2', 'Sled Push', 'Run 3', 'Sled Pull', 'Run 4', 'Burpee Broad Jumps',
      'Run 5', 'Row', 'Run 6', 'Farmers Carry', 'Run 7', 'Sandbag Lunges', 'Run 8', 'Wall Balls',
    ])
  })

  it('uses the 25/26 rulebook loads per division', () => {
    expect(DIVISIONS.menOpen.stations.sledPush.loadKg).toBe(152)
    expect(DIVISIONS.womenOpen.stations.sledPush.loadKg).toBe(102)
    expect(DIVISIONS.menPro.stations.sledPull.loadKg).toBe(153)
    expect(DIVISIONS.womenPro.stations.wallBalls.loadKg).toBe(6)
    expect(DIVISIONS.menOpen.stations.wallBalls.quantity).toBe(100)
    expect(DIVISIONS.menOpen.stations.farmersCarry.quantity).toBe(200)
  })
})

describe('race time calculations (no fatigue)', () => {
  it('sums runs, stations and roxzone exactly', () => {
    const r = evaluateRace(flatPlan())
    expect(r.totals.runSec).toBeCloseTo(8 * 300)
    expect(r.totals.stationSec).toBeCloseTo(8 * 200)
    expect(r.totals.roxzoneSec).toBeCloseTo(8 * 25 + 20)
    expect(r.totals.totalSec).toBeCloseTo(2400 + 1600 + 220)
    expect(r.totals.avgRunPaceSec).toBeCloseTo(300)
    expect(r.totals.avgStationSec).toBeCloseTo(200)
    expect(r.totals.runShare + r.totals.stationShare + r.totals.roxzoneShare).toBeCloseTo(1)
    expect(r.segments.at(-1)!.clockSec).toBeCloseTo(r.totals.totalSec)
  })

  it('applies global deltas and per-station deltas', () => {
    const p = flatPlan()
    p.controls.runPaceDeltaSec = -10
    p.controls.stationDeltaSec.sledPush = -30
    p.controls.roxzoneDeltaSec = -80
    const r = evaluateRace(p)
    expect(r.totals.runSec).toBeCloseTo(8 * 290)
    expect(r.totals.stationSec).toBeCloseTo(8 * 200 - 30)
    expect(r.totals.roxzoneSec).toBeCloseTo(8 * 25 + 20 - 80)
  })

  it('adds breaks x rest x rest multiplier to station time', () => {
    const p = flatPlan()
    p.stations.wallBalls.breaks = 4
    p.stations.wallBalls.restPerBreakSec = 10
    p.controls.restMultiplier = 1.5
    const r = evaluateRace(p)
    expect(r.stations[7].timeSec).toBeCloseTo(200 + 60)
    expect(r.stations[7].restSec).toBeCloseTo(60)
  })

  it('manual overrides replace computed values', () => {
    const p = flatPlan()
    p.runs[3].overrideSec = 333
    p.stations.row.overrideSec = 222
    const r = evaluateRace(p)
    expect(r.runs[3].timeSec).toBe(333)
    expect(r.runs[3].overridden).toBe(true)
    expect(r.stations[4].timeSec).toBe(222)
  })

  it('scales station time with load and distance', () => {
    const p = flatPlan()
    p.stations.sledPush.loadKg = 152 * 1.1
    expect(scaledStationBase(p, 'sledPush')).toBeCloseTo(220)
    p.stations.wallBalls.quantity = 50
    expect(scaledStationBase(p, 'wallBalls')).toBeLessThan(110)
  })

  it('applies manual decay % to run pace', () => {
    const p = flatPlan()
    p.runs[7].decayPct = 10
    expect(evaluateRace(p).runs[7].timeSec).toBeCloseTo(330)
  })
})

describe('fatigue model', () => {
  it('run 1 is unaffected by fatigue and later runs slow down', () => {
    const r = evaluateRace(createPlan('menOpen'))
    expect(r.runs[0].fatiguePct).toBe(0)
    for (let i = 1; i < 8; i++) expect(r.runs[i].timeSec).toBeGreaterThan(r.runs[0].timeSec)
  })

  it('does not apply a uniform slowdown: transitions differ by preceding station', () => {
    const r = evaluateRace(createPlan('menOpen'))
    const pcts = r.runs.slice(1).map((x) => x.fatiguePct)
    expect(new Set(pcts.map((x) => x.toFixed(1))).size).toBeGreaterThan(4)
    // the run after the sled push (run 3) is slowed more than the run after the SkiErg (run 2)
    expect(r.runs[2].fatiguePct).toBeGreaterThan(r.runs[1].fatiguePct * 2)
    // the run after farmers (grip-dominant) recovers relative to the run after the row
    expect(r.runs[6].fatiguePct).toBeLessThan(r.runs[5].fatiguePct)
  })

  it('heavier leg stations cause bigger isolated run slowdowns', () => {
    const p = createPlan('menOpen')
    expect(isolatedTransitionSlowdownPct(p, 'sledPush', 180)).toBeGreaterThan(isolatedTransitionSlowdownPct(p, 'skierg', 180))
    expect(isolatedTransitionSlowdownPct(p, 'sledPush', 240)).toBeGreaterThan(isolatedTransitionSlowdownPct(p, 'sledPush', 120))
  })

  it('global, run and station fatigue sliders scale the result monotonically', () => {
    const total = (f: (p: RacePlan) => void) => {
      const p = createPlan('menOpen')
      f(p)
      return evaluateRace(p).totals.totalSec
    }
    const base = total(() => {})
    expect(total((p) => (p.controls.globalFatigue = 0.5))).toBeLessThan(base)
    expect(total((p) => (p.controls.globalFatigue = 1.5))).toBeGreaterThan(base)
    expect(total((p) => (p.controls.runFatigue = 2))).toBeGreaterThan(base)
    expect(total((p) => (p.controls.stationFatigue = 0))).toBeLessThan(base)
    expect(total((p) => (p.athlete.fatigueSensitivity = 1.3))).toBeGreaterThan(base)
    expect(total((p) => (p.athlete.recoveryCapacity = 1.5))).toBeLessThan(base)
  })

  it('zero fatigue makes every run equal to its base pace', () => {
    const p = createPlan('menOpen', { runPaceSec: 280 })
    p.controls.globalFatigue = 0
    const r = evaluateRace(p)
    r.runs.forEach((x) => expect(x.timeSec).toBeCloseTo(280))
  })

  it('a per-run fatigue adjustment only scales that run', () => {
    const p = createPlan('menOpen')
    const before = evaluateRace(p)
    p.runs[4].fatigueAdjPct = 100
    const after = evaluateRace(p)
    expect(after.runs[4].fatigueSec).toBeCloseTo(before.runs[4].fatigueSec * 2, 0)
    expect(after.runs[3].timeSec).toBeCloseTo(before.runs[3].timeSec)
  })

  it('caps slowdown at maxSlowdownPct', () => {
    const p = createPlan('menOpen')
    p.controls.globalFatigue = 50
    const r = evaluateRace(p)
    r.segments.forEach((s) => expect(s.fatiguePct).toBeLessThanOrEqual(p.model.maxSlowdownPct + 1e-9))
  })

  it('pacing strategies change the run profile', () => {
    const p = createPlan('menOpen')
    const even = evaluateRace(p)
    p.controls.pacing = 'fastStart'
    const fast = evaluateRace(p)
    expect(fast.runs[0].timeSec).toBeLessThan(even.runs[0].timeSec)
    // faster start accumulates more fatigue: later runs slower
    expect(fast.runs[7].fatiguePct).toBeGreaterThan(even.runs[7].fatiguePct)
    p.controls.pacing = 'conservative'
    const cons = evaluateRace(p)
    expect(cons.runs[0].timeSec).toBeGreaterThan(even.runs[0].timeSec)
    expect(cons.runs[7].timeSec).toBeLessThan(even.runs[7].timeSec)
    p.controls.pacing = 'custom'
    p.controls.customPacingPct = [0, 0, 0, 0, 0, 0, 0, 10]
    expect(evaluateRace(p).runs[7].timeSec).toBeGreaterThan(even.runs[7].timeSec)
  })

  it('doubles reduces station time but not run distance', () => {
    const single = evaluateRace(createPlan('menOpen'))
    const dbl = evaluateRace(changeDivision(createPlan('menOpen'), 'doublesMen'))
    expect(dbl.totals.stationSec).toBeLessThan(single.totals.stationSec * 0.7)
    expect(dbl.runs[0].timeSec).toBeCloseTo(single.runs[0].timeSec)
  })

  it('is deterministic and does not mutate the plan', () => {
    const p = createPlan('womenOpen')
    const snapshot = JSON.stringify(p)
    const a = evaluateRace(p)
    const b = evaluateRace(p)
    expect(a.totals.totalSec).toBe(b.totals.totalSec)
    expect(JSON.stringify(p)).toBe(snapshot)
  })
})

describe('roxzone', () => {
  it('distance mode uses metres x roxzone pace + transition', () => {
    const p = flatPlan()
    p.roxzone = { ...p.roxzone, mode: 'distance', distancePerStationM: [100, 100, 100, 100, 100, 100, 100, 200], movePaceSecPerKm: 400, transitionSec: 5 }
    const r = evaluateRace(p)
    expect(r.roxzoneByStationSec[0]).toBeCloseTo(45)
    expect(r.roxzoneByStationSec[7]).toBeCloseTo(85)
    expect(r.totals.roxzoneSec).toBeCloseTo(7 * 45 + 85 + 20)
  })

  it('auto roxzone pace follows run pace with the configured penalty', () => {
    const p = flatPlan()
    p.roxzone = { ...p.roxzone, mode: 'distance', distancePerStationM: Array(8).fill(100), movePaceSecPerKm: null, transitionSec: 0, congestionSec: 0 }
    expect(evaluateRace(p).totals.roxzoneSec).toBeCloseTo(8 * 0.1 * 300 * 1.3)
  })

  it('longer roxzone venues are slower', () => {
    const p = flatPlan()
    p.roxzone = { ...p.roxzone, mode: 'distance', distancePerStationM: Array(8).fill(60) }
    const short = evaluateRace(p).totals.totalSec
    p.roxzone.distancePerStationM = Array(8).fill(120)
    expect(evaluateRace(p).totals.totalSec).toBeGreaterThan(short)
  })
})
