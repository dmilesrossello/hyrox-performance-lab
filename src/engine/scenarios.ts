/** Scenario comparison. */
import type { RacePlan } from './model'
import { evaluateRace, type RaceResult } from './race'

export interface Scenario {
  id: string
  name: string
  notes: string
  createdAt: string
  updatedAt: string
  plan: RacePlan
}

export interface SegmentDelta {
  key: string
  name: string
  aSec: number
  bSec: number
  deltaSec: number
}

export interface ScenarioComparison {
  a: RaceResult
  b: RaceResult
  totalDeltaSec: number
  totalDeltaPct: number
  runDeltaSec: number
  stationDeltaSec: number
  roxzoneDeltaSec: number
  /** Segment deltas, largest time saved (most negative) first. */
  segments: SegmentDelta[]
}

export function compareResults(a: RaceResult, b: RaceResult): ScenarioComparison {
  const segments: SegmentDelta[] = a.segments.map((s, i) => ({
    key: s.key,
    name: s.name,
    aSec: s.timeSec,
    bSec: b.segments[i].timeSec,
    deltaSec: b.segments[i].timeSec - s.timeSec,
  }))
  segments.push({
    key: 'roxzone',
    name: 'Roxzone',
    aSec: a.totals.roxzoneSec,
    bSec: b.totals.roxzoneSec,
    deltaSec: b.totals.roxzoneSec - a.totals.roxzoneSec,
  })
  segments.sort((x, y) => x.deltaSec - y.deltaSec)
  const totalDeltaSec = b.totals.totalSec - a.totals.totalSec
  return {
    a,
    b,
    totalDeltaSec,
    totalDeltaPct: (totalDeltaSec / a.totals.totalSec) * 100,
    runDeltaSec: b.totals.runSec - a.totals.runSec,
    stationDeltaSec: b.totals.stationSec - a.totals.stationSec,
    roxzoneDeltaSec: b.totals.roxzoneSec - a.totals.roxzoneSec,
    segments,
  }
}

export function compareScenarios(a: RacePlan, b: RacePlan): ScenarioComparison {
  return compareResults(evaluateRace(a), evaluateRace(b))
}
