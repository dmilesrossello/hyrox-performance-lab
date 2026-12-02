import { describe, expect, it } from 'vitest'
import { createPlan } from '../plan'
import { emptyTest, type TestRecord } from '../records'
import { defaultTeam } from '../team'
import { PROGRESS_MAX_POINTS, predictAsOf, progressDates, replayProgress, replayTeamProgress, summariseProgress, testTrends } from '../progress'
import { STATION_META } from '../standards'

const run5k = (date: string, sec: number): TestRecord => ({ ...emptyTest('run_tt', date), distanceM: 5000, resultSec: sec })
const row = (date: string, sec: number): TestRecord => ({ ...emptyTest('station', date), stationId: 'row', distanceM: 1000, resultSec: sec })
const name = (id: keyof typeof STATION_META) => STATION_META[id].name

describe('progress over time', () => {
  const tests = [run5k('2026-09-01', 24 * 60), row('2026-09-01', 240), run5k('2026-10-15', 23 * 60), row('2026-11-20', 228), run5k('2026-11-20', 22 * 60)]
  const input = { base: createPlan('menOpen'), tests, races: [], useCalibration: true }

  it('replays one point per day with data, in date order', () => {
    expect(progressDates(tests, [])).toEqual(['2026-09-01', '2026-10-15', '2026-11-20'])
    const pts = replayProgress(input)
    expect(pts.map((p) => p.testCount)).toEqual([2, 3, 5])
    expect(pts.every((p) => p.optimisticSec <= p.realisticSec && p.realisticSec <= p.conservativeSec)).toBe(true)
  })

  it('only uses data logged on or before each day, so faster tests bring the finish down', () => {
    const pts = replayProgress(input)
    expect(pts[1].realisticSec).toBeLessThan(pts[0].realisticSec)
    expect(pts[2].realisticSec).toBeLessThan(pts[1].realisticSec)
    // a test added later never changes an earlier point
    const later = replayProgress({ ...input, tests: [...tests, run5k('2026-12-01', 20 * 60)] })
    expect(later[0].realisticSec).toBe(pts[0].realisticSec)
    const s = summariseProgress(pts)!
    expect(s.changeSec).toBeLessThan(0)
    expect(s.firstDate).toBe('2026-09-01')
  })

  it('ignores future data and keeps the most recent days when there are many', () => {
    const p = predictAsOf(input, '2026-09-01')
    const only = replayProgress({ ...input, tests: tests.slice(0, 2) }, ['2026-09-01'])[0]
    expect(p.realistic.totals.totalSec).toBe(only.realisticSec)
    const many = Array.from({ length: PROGRESS_MAX_POINTS + 5 }, (_, i) => run5k(`2026-01-${String(i + 1).padStart(2, '0')}`, 1400))
    const days = progressDates(many, [])
    expect(days).toHaveLength(PROGRESS_MAX_POINTS)
    expect(days.at(-1)).toBe(many.at(-1)!.date)
  })

  it('combines both partners on the same days for the team', () => {
    const b = { ...input, name: 'B', tests: [run5k('2026-10-01', 25 * 60)] }
    const pts = replayTeamProgress({ ...input, name: 'A' }, b, defaultTeam(['a', 'b']), createPlan('menOpen').roxzone)
    expect(pts.map((p) => p.date)).toEqual(['2026-09-01', '2026-10-01', '2026-10-15', '2026-11-20'])
    expect(pts[3].testCount).toBe(6)
    expect(pts[3].realisticSec).toBeGreaterThan(0)
  })

  it('lists tests logged at least twice, newest first, with change from first to latest', () => {
    const tr = testTrends(tests, name)
    expect(tr.map((t) => t.key)).toEqual(['run_tt:5000', 'station:row'])
    expect(tr[0].points).toHaveLength(3)
    expect(tr[0].changePct).toBeCloseTo(-2 / 24)
    expect(testTrends([run5k('2026-01-01', 1300)], name)).toEqual([])
  })
})
