import { describe, expect, it } from 'vitest'
import { athleteData } from '../storage/schema'
import { emptyTest } from '../engine/records'
import { clearExampleData, exampleDataState, guideSteps, isExampleTest } from './firstRun'

const ownTest = () => ({ ...emptyTest('run_tt', '2026-12-01'), distanceM: 5000, resultSec: 21 * 60 })

describe('first-run guide', () => {
  it('flags a fresh profile as example data only', () => {
    const d = athleteData('New')
    expect(d.tests.length).toBeGreaterThan(0)
    expect(d.tests.every(isExampleTest)).toBe(true)
    expect(exampleDataState(d)).toMatchObject({ ownCount: 0, usesExample: true, onlyExample: true })
    expect(guideSteps(d).map((s) => s.done)).toEqual([false, false, false])
  })

  it('marks step 1 done once the athlete adds a test, step 2 once examples are gone', () => {
    const d = athleteData('New')
    d.tests.push(ownTest())
    expect(exampleDataState(d)).toMatchObject({ ownCount: 1, usesExample: true, onlyExample: false })
    expect(guideSteps(d).map((s) => s.done)).toEqual([true, false, false])
    clearExampleData(d)
    expect(d.tests).toHaveLength(1)
    expect(exampleDataState(d).usesExample).toBe(false)
    expect(guideSteps(d).map((s) => s.done)).toEqual([true, true, false])
    // step 3: own data on a second day starts the progress line
    d.tests.push({ ...ownTest(), date: '2026-12-08' })
    expect(guideSteps(d).map((s) => s.done)).toEqual([true, true, true])
    expect(guideSteps(d)[2]).toMatchObject({ page: 'overview', anchor: 'progress' })
  })

  it('drops automatic snapshots made only from example data, keeps ones saved by hand', () => {
    const d = athleteData('New')
    const snap = { id: 's', date: '2026-12-01', divisionId: 'menOpen', realisticSec: 4800, optimisticSec: 4600, conservativeSec: 5000, runSec: 0, stationSec: 0, roxzoneSec: 0 }
    d.predictions = [{ ...snap, id: 'a', auto: true }, { ...snap, id: 'm' }] as typeof d.predictions
    clearExampleData(d)
    expect(d.tests).toEqual([])
    expect(d.predictions.map((p) => p.id)).toEqual(['m'])
    // still nothing of their own: the prediction runs on starting estimates, so keep flagging it
    expect(exampleDataState(d)).toMatchObject({ exampleCount: 0, onlyExample: true, usesExample: true })
  })

  it('keeps automatic snapshots when the athlete already has their own tests', () => {
    const d = athleteData('New')
    d.tests.push(ownTest())
    d.predictions = [{ id: 'a', auto: true }] as unknown as typeof d.predictions
    clearExampleData(d)
    expect(d.predictions).toHaveLength(1)
  })
})
