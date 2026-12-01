/**
 * Improvement "levers": pure plan transformations used by the target calculator and analytics.
 * Each lever applies a fractional improvement x (0.05 = 5% faster / smaller).
 */
import type { RacePlan } from './model'
import { clonePlan } from './plan'
import { STATION_IDS, type StationId } from './standards'

export type Lever = (plan: RacePlan, x: number) => RacePlan

export const improveRunning: Lever = (plan, x) => {
  const p = clonePlan(plan)
  p.runs.forEach((r) => {
    r.basePaceSec *= 1 - x
    if (r.overrideSec != null) r.overrideSec *= 1 - x
  })
  return p
}

export function improveStations(ids: readonly StationId[] = STATION_IDS): Lever {
  return (plan, x) => {
    const p = clonePlan(plan)
    for (const id of ids) {
      p.stations[id].baseSec *= 1 - x
      if (p.stations[id].overrideSec != null) p.stations[id].overrideSec! *= 1 - x
    }
    return p
  }
}

export const improveRoxzone: Lever = (plan, x) => {
  const p = clonePlan(plan)
  const f = 1 - x
  p.roxzone = {
    entrySec: p.roxzone.entrySec * f,
    exitSec: p.roxzone.exitSec * f,
    transitionSec: p.roxzone.transitionSec * f,
    congestionSec: p.roxzone.congestionSec * f,
  }
  return p
}

/** Better hybrid conditioning: lower fatigue sensitivity. */
export const improveFatigue: Lever = (plan, x) => {
  const p = clonePlan(plan)
  p.athlete.fatigueSensitivity *= 1 - x
  return p
}

export const improveEverything: Lever = (plan, x) => improveRoxzone(improveStations()(improveRunning(plan, x), x), x)

/** Station improvements weighted per station (weights are normalised so the max weight gets x). */
export function improveWeighted(weights: Partial<Record<StationId, number>>): Lever {
  const max = Math.max(1e-9, ...Object.values(weights).map((w) => w ?? 0))
  return (plan, x) => {
    const p = clonePlan(plan)
    for (const id of STATION_IDS) {
      const w = (weights[id] ?? 0) / max
      p.stations[id].baseSec *= 1 - x * w
    }
    return p
  }
}

export function compose(...levers: Lever[]): Lever {
  return (plan, x) => levers.reduce((p, l) => l(p, x), plan)
}
