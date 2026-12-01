/**
 * Target time calculator. Uses bisection through the full race model, so fatigue knock-on effects
 * are included (e.g. a faster sled push also reduces fatigue in the next run).
 */
import {
  compose,
  improveEverything,
  improveFatigue,
  improveRoxzone,
  improveRunning,
  improveStations,
  improveWeighted,
  type Lever,
} from './levers'
import type { RacePlan } from './model'
import { evaluateRace, type RaceResult } from './race'
import type { StationId } from './standards'

export interface SolveResult {
  /** Required improvement fraction, or null when the target is unreachable within maxX. */
  x: number | null
  result: RaceResult
}

/** Find the smallest x in [0, maxX] such that total(lever(plan, x)) <= target. */
export function solveLever(plan: RacePlan, targetSec: number, lever: Lever, maxX = 0.5, tol = 1e-4): SolveResult {
  const total = (x: number) => evaluateRace(lever(plan, x)).totals.totalSec
  if (total(0) <= targetSec) return { x: 0, result: evaluateRace(plan) }
  if (total(maxX) > targetSec) return { x: null, result: evaluateRace(lever(plan, maxX)) }
  let lo = 0
  let hi = maxX
  while (hi - lo > tol) {
    const mid = (lo + hi) / 2
    if (total(mid) <= targetSec) hi = mid
    else lo = mid
  }
  return { x: hi, result: evaluateRace(lever(plan, hi)) }
}

export interface Strategy {
  id: string
  name: string
  description: string
  x: number | null
  result: RaceResult
}

export interface TargetAnalysis {
  targetSec: number
  current: RaceResult
  gapSec: number
  achieved: boolean
  /** Balanced requirement (everything improves by the same %). */
  required: RaceResult
  requiredX: number | null
  strategies: Strategy[]
  /** Combinations: for each running improvement, the station improvement needed. */
  combos: { runPct: number; stationPct: number | null }[]
  /** Segments that need the most improvement in the balanced requirement. */
  segmentGaps: { key: string; name: string; currentSec: number; requiredSec: number; deltaSec: number }[]
}

/** Station weights by fatigue-adjusted share of time, used for the "fix weaknesses" strategy. */
export function weaknessWeights(current: RaceResult, weakness?: Partial<Record<StationId, number>>): Partial<Record<StationId, number>> {
  if (weakness) return weakness
  const w: Partial<Record<StationId, number>> = {}
  for (const s of current.stations) w[s.stationId!] = s.timeSec
  return w
}

export function analyseTarget(plan: RacePlan, targetSec: number, weakness?: Partial<Record<StationId, number>>): TargetAnalysis {
  const current = evaluateRace(plan)
  const gapSec = current.totals.totalSec - targetSec
  const balanced = solveLever(plan, targetSec, improveEverything)

  const roxCap = 0.6
  const roxFirst: Lever = (p, x) => {
    // spend up to the Roxzone cap first, then balanced improvement on running + stations
    const roxX = Math.min(roxCap, x * 4)
    const rest = Math.max(0, x - roxCap / 4)
    return improveStations()(improveRunning(improveRoxzone(p, roxX), rest), rest)
  }

  const defs: { id: string; name: string; description: string; lever: Lever; max?: number }[] = [
    { id: 'balanced', name: 'Balanced', description: 'Running, stations and Roxzone all improve by the same %.', lever: improveEverything },
    { id: 'running', name: 'Running only', description: 'Only running pace improves.', lever: improveRunning },
    { id: 'stations', name: 'Stations only', description: 'All eight stations improve by the same %.', lever: improveStations() },
    { id: 'weakness', name: 'Fix weaknesses', description: 'Station improvement weighted toward your biggest time costs.', lever: improveWeighted(weaknessWeights(current, weakness)) },
    { id: 'fatigue', name: 'Better hybrid conditioning', description: 'Lower fatigue sensitivity: fresh speed unchanged, less slowdown.', lever: improveFatigue, max: 0.9 },
    { id: 'roxFirst', name: 'Roxzone first', description: 'Cut Roxzone (up to 60%) first, then run + stations.', lever: roxFirst },
    { id: 'runStations', name: 'Run + stations', description: 'Running and stations improve equally, Roxzone unchanged.', lever: compose(improveRunning, improveStations()) },
  ]
  const strategies: Strategy[] = defs.map((d) => {
    const s = solveLever(plan, targetSec, d.lever, d.max ?? 0.5)
    return { id: d.id, name: d.name, description: d.description, x: s.x, result: s.result }
  })

  const combos = [0, 2, 4, 6, 8, 10].map((runPct) => {
    const base = improveRunning(plan, runPct / 100)
    const s = solveLever(base, targetSec, improveStations())
    return { runPct, stationPct: s.x == null ? null : s.x * 100 }
  })

  const required = balanced.result
  const segmentGaps = current.segments
    .map((s, i) => ({ key: s.key, name: s.name, currentSec: s.timeSec, requiredSec: required.segments[i].timeSec, deltaSec: s.timeSec - required.segments[i].timeSec }))
    .concat([{ key: 'roxzone', name: 'Roxzone', currentSec: current.totals.roxzoneSec, requiredSec: required.totals.roxzoneSec, deltaSec: current.totals.roxzoneSec - required.totals.roxzoneSec }])
    .sort((a, b) => b.deltaSec - a.deltaSec)

  return { targetSec, current, gapSec, achieved: gapSec <= 0, required, requiredX: balanced.x, strategies, combos, segmentGaps }
}

