import { describe, expect, it } from 'vitest'
import { createPlan } from '../plan'
import { evaluateRace } from '../race'
import { pairSoloEquivalent, predictTeam, defaultTeam, soloAtStandard, type MemberInput } from '../team'
import { encodeFit, parseFit, type EncodeMessage } from '../fit'
import { analyseFit, decoupling, fitToTests, guessRoles } from '../fitAnalysis'
import { buildPlanFromTests } from '../prediction'
import { emptyTest } from '../records'
import { STATION_IDS } from '../standards'

const member = (name: string, pace: number, stationScale = 1): MemberInput => {
  const plan = createPlan('menOpen', { runPaceSec: pace })
  for (const id of STATION_IDS) plan.stations[id].baseSec *= stationScale
  const r = evaluateRace(plan).totals.totalSec
  return { name, plan, realisticSec: r, optimisticSec: r * 0.96, conservativeSec: r * 1.05 }
}

describe('doubles team', () => {
  it('splits work so both partners work the same time, with the harmonic mean as the result', () => {
    expect(pairSoloEquivalent(200, 200, 0.5)).toBeCloseTo(200)
    const a = 180, b = 240
    const opt = b / (a + b)
    expect(pairSoloEquivalent(a, b, opt)).toBeCloseTo((2 * a * b) / (a + b))
    // any other split is slower
    expect(pairSoloEquivalent(a, b, opt + 0.15)).toBeGreaterThan(pairSoloEquivalent(a, b, opt))
    expect(pairSoloEquivalent(a, b, opt - 0.15)).toBeGreaterThan(pairSoloEquivalent(a, b, opt))
  })

  it('identical partners match a doubles race of one athlete', () => {
    const a = member('A', 280)
    const t = predictTeam(a, member('B', 280), defaultTeam(['a', 'b']))
    const solo = createPlan('doublesMen', { runPaceSec: 280 })
    expect(t.realisticSec).toBeCloseTo(evaluateRace(solo).totals.totalSec, 0)
    expect(t.stations.every((s) => Math.abs(s.shareA - 0.5) < 1e-9)).toBe(true)
  })

  it('runs at the slower partner, stations get faster with a stronger partner', () => {
    const fastRunner = member('Runner', 250, 1.2)
    const strong = member('Strong', 300, 0.8)
    const t = predictTeam(fastRunner, strong, defaultTeam(['a', 'b']))
    expect(t.runs.every((r) => r.limiter === 'b')).toBe(true)
    // stronger partner takes more than half of every station
    expect(t.stations.every((s) => s.shareA < 0.5)).toBe(true)
    const slowerPair = predictTeam(fastRunner, member('Weak', 300, 1.2), defaultTeam(['a', 'b']))
    expect(t.realisticSec).toBeLessThan(slowerPair.realisticSec)
    expect(t.optimisticSec).toBeLessThan(t.realisticSec)
    expect(t.conservativeSec).toBeGreaterThan(t.realisticSec)
  })

  it('rescales a member to the team standard when loads differ', () => {
    const p = createPlan('womenOpen')
    expect(soloAtStandard(p, 'sledPush', 'doublesMen')).toBeGreaterThan(p.stations.sledPush.baseSec)
    expect(soloAtStandard(p, 'skierg', 'doublesMen')).toBeCloseTo(p.stations.skierg.baseSec)
  })
})

/** Synthetic activity: laps of (distance m, seconds, avg HR) and 1 Hz records. */
function makeFit(laps: { d: number; s: number; hr: number }[], records: { speed: number; hr: number }[] = []): ArrayBuffer {
  const msgs: EncodeMessage[] = []
  const start = 1_000_000_000
  msgs.push({ global: 18, fields: [{ num: 2, type: 'u32', value: start }, { num: 5, type: 'u8', value: 10 }, { num: 7, type: 'u32', value: laps.reduce((a, l) => a + l.s, 0) * 1000 }, { num: 16, type: 'u8', value: 160 }, { num: 17, type: 'u8', value: 182 }] })
  records.forEach((r, i) => msgs.push({ global: 20, fields: [{ num: 253, type: 'u32', value: start + i }, { num: 3, type: 'u8', value: r.hr }, { num: 6, type: 'u16', value: r.speed * 1000 }] }))
  let t = start
  for (const l of laps) {
    msgs.push({ global: 19, fields: [{ num: 2, type: 'u32', value: t }, { num: 7, type: 'u32', value: l.s * 1000 }, { num: 8, type: 'u32', value: l.s * 1000 }, { num: 9, type: 'u32', value: l.d ? l.d * 100 : null }, { num: 15, type: 'u8', value: l.hr }] })
    t += l.s
  }
  return encodeFit(msgs)
}

describe('FIT files', () => {
  it('rejects files that are not FIT', () => {
    expect(() => parseFit(new TextEncoder().encode('hello world, not a fit file').buffer)).toThrow(/FIT/)
  })

  it('decodes session, laps and records', () => {
    const act = parseFit(makeFit([{ d: 1000, s: 240, hr: 150 }, { d: 0, s: 200, hr: 165 }], [{ speed: 4, hr: 140 }, { speed: 4.2, hr: 142 }]))
    expect(act.sport).toBe('training')
    expect(act.maxHr).toBe(182)
    expect(act.laps).toHaveLength(2)
    expect(act.laps[0]).toMatchObject({ distanceM: 1000, timerSec: 240, avgHr: 150, startSec: 0 })
    expect(act.laps[1].distanceM).toBeNull()
    expect(act.laps[1].startSec).toBe(240)
    expect(act.records).toHaveLength(2)
    expect(act.records[1]).toMatchObject({ t: 1, hr: 142, speed: 4.2 })
  })

  it('labels a HYROX-style session and measures station slowdown', () => {
    const laps = [
      { d: 1000, s: 240, hr: 160 }, { d: 0, s: 270, hr: 170 },
      { d: 1000, s: 260, hr: 168 }, { d: 0, s: 180, hr: 175 },
      { d: 1000, s: 276, hr: 172 },
    ]
    const act = parseFit(makeFit(laps))
    const roles = guessRoles(act)
    expect(roles).toEqual(['run', 'skierg', 'run', 'sledPush', 'run'])
    const a = analyseFit(act, roles)
    expect(a.hybrid.map((h) => h.afterStation)).toEqual(['skierg', 'sledPush'])
    expect(a.hybrid[1].slowdownPct).toBeCloseTo(15)
    const tests = fitToTests(act, a, 'sim.fit')
    expect(tests.map((t) => t.category)).toEqual(['hybrid_run', 'hybrid_run'])
    expect(tests[0].fit?.fileName).toBe('sim.fit')
  })

  it('saves a run / station sequence in race order as a benchmark workout', () => {
    const laps = [
      { d: 1000, s: 240, hr: 160 }, { d: 0, s: 270, hr: 170 },
      { d: 1000, s: 260, hr: 168 }, { d: 0, s: 180, hr: 175 },
      { d: 1000, s: 276, hr: 172 }, { d: 0, s: 30, hr: 150 }, { d: 0, s: 260, hr: 174 },
      { d: 1000, s: 290, hr: 175 },
    ]
    const act = parseFit(makeFit(laps))
    const roles = guessRoles(act)
    // the short lap before the sled pull is treated as rest; stations are labelled in race order
    expect(roles).toEqual(['run', 'skierg', 'run', 'sledPush', 'run', 'rest', 'sledPull', 'run'])
    const [t, ...rest] = fitToTests(act, analyseFit(act, roles), 'bench.fit', roles)
    expect(rest).toHaveLength(0)
    expect(t.category).toBe('stage_sim')
    expect(t.reps).toBe(3)
    expect(t.splitsSec).toEqual([240, 270, 260, 180, 276, 260])
    expect(t.fit?.stationHr).toEqual({ skierg: 170, sledPush: 175, sledPull: 174 })
    // the benchmark feeds the prediction: inferred station times and run fatigue factors
    const d = buildPlanFromTests(createPlan('menOpen'), [t], '2026-12-01')
    expect(d.simulation?.stages).toBe(3)
    expect(d.stations.sledPush.source).toBe('simulation')
  })

  it('turns run reps with recovery laps into intervals with fade and cardiac drift', () => {
    // 6 x 1 km with 30 s standing rests (lap presses without distance)
    const reps = [240, 242, 245, 250, 252, 256]
    const laps = reps.flatMap((s, i) => [{ d: 1000, s, hr: 160 + i * 2 }, ...(i < reps.length - 1 ? [{ d: 0, s: 30, hr: 140 }] : [])])
    const act = parseFit(makeFit(laps))
    const a = analyseFit(act, guessRoles(act))
    expect(a.fadePct).toBeCloseTo(((254 - 241) / 241) * 100, 1)
    expect(a.cardiacDriftPct!).toBeGreaterThan(a.fadePct!)
    const [t] = fitToTests(act, a, 'reps.fit')
    expect(t.category).toBe('intervals')
    expect(t.splitsSec).toEqual(reps)
  })

  it('keeps an easy run with auto-laps out of the interval estimate', () => {
    // 10 km easy at about 5:35/km, auto-lap every 1 km plus a short last lap, steady heart rate
    const paces = [345, 336, 333, 335, 331, 334, 338, 332, 336, 334]
    const laps = [...paces.map((s, i) => ({ d: 1000, s, hr: 138 + i })), { d: 420, s: 140, hr: 149 }]
    const recs = Array.from({ length: 1200 }, () => ({ speed: 3, hr: 142 }))
    const act = parseFit(makeFit(laps, recs))
    const roles = guessRoles(act)
    expect(roles.every((r) => r === 'run')).toBe(true)
    const tests = fitToTests(act, analyseFit(act, roles), 'easy.fit', roles)
    expect(tests.map((t) => t.category)).not.toContain('intervals')
    expect(tests).toHaveLength(0) // the import panel saves durability metrics only
    // and the prediction's fresh pace is untouched by it
    const base = createPlan('menOpen')
    const none = buildPlanFromTests(base, [], '2026-12-01')
    const after = buildPlanFromTests(base, tests, '2026-12-01')
    expect(after.running.freshPaceSec).toBe(none.running.freshPaceSec)
  })

  it('does not take one slow hilly lap in an easy run for a recovery', () => {
    const paces = [334, 336, 333, 420, 335, 331, 334, 410, 336, 334]
    const act = parseFit(makeFit(paces.map((s) => ({ d: 1000, s, hr: 140 }))))
    const roles = guessRoles(act)
    expect(roles.every((r) => r === 'run')).toBe(true)
    expect(fitToTests(act, analyseFit(act, roles), 'hills.fit', roles)).toHaveLength(0)
  })

  it('reads jog recoveries as rest and leaves the warm-up out of the reps', () => {
    // 2 km warm-up lap, then 5 x (1 km rep, 400 m jog), then a cool-down lap
    const reps = [238, 240, 241, 243, 246]
    const laps = [
      { d: 2000, s: 680, hr: 130 },
      ...reps.flatMap((s, i) => [{ d: 1000, s, hr: 165 + i }, ...(i < reps.length - 1 ? [{ d: 400, s: 160, hr: 145 }] : [])]),
      { d: 1500, s: 520, hr: 140 },
    ]
    const act = parseFit(makeFit(laps))
    const roles = guessRoles(act)
    expect(roles).toEqual(['run', 'run', 'rest', 'run', 'rest', 'run', 'rest', 'run', 'rest', 'run', 'run'])
    const tests = fitToTests(act, analyseFit(act, roles), 'track.fit', roles)
    expect(tests).toHaveLength(1)
    expect(tests[0].category).toBe('intervals')
    expect(tests[0].splitsSec).toEqual(reps)
  })

  it('measures aerobic decoupling and uses it in the endurance factor', () => {
    const recs = Array.from({ length: 1200 }, (_, i) => ({ speed: 3.5, hr: i < 600 ? 150 : 165 }))
    const act = parseFit(makeFit([{ d: 4200, s: 1200, hr: 157 }], recs))
    expect(decoupling(act)).toBeCloseTo(10, 0)
    const base = createPlan('menOpen')
    const t = emptyTest('custom', '2026-11-01')
    t.fit = { fileName: 'x.fit', decouplingPct: 10, cardiacDriftPct: null, fadePct: null }
    const worse = buildPlanFromTests(base, [t], '2026-12-01')
    const t2 = { ...t, fit: { ...t.fit, decouplingPct: 2 } }
    const better = buildPlanFromTests(base, [t2], '2026-12-01')
    expect(worse.running.enduranceFactor).toBeGreaterThan(1)
    expect(better.running.enduranceFactor).toBeLessThan(1)
  })
})
