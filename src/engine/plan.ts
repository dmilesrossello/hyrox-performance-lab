/** Factories for race plans. */
import {
  DEFAULT_MODEL,
  defaultAthlete,
  defaultControls,
  type RacePlan,
  type RoxzoneInput,
  type StationInput,
} from './model'
import { cloneDivision, STATION_IDS, type DivisionId, type StationId } from './standards'

/**
 * DEMO starting values, NOT benchmarks. SkiErg 4:15, Row 3:50, Wall Balls 4:30 and the
 * 4:00 1 km / 22:00 5 km running tests are the example inputs from the product brief; the other
 * stations are round placeholders so the calculator has something to show before the athlete
 * enters their own test results.
 */
export const DEMO_STATION_BASES: Record<StationId, number> = {
  skierg: 255,
  sledPush: 180,
  sledPull: 270,
  burpeeBroadJump: 270,
  row: 230,
  farmersCarry: 110,
  sandbagLunges: 240,
  wallBalls: 270,
}

export const DEMO_RUN_PACE = 275 // 4:35/km, Riegel 10 km-equivalent pace of a 22:00 5 km

/** Roxzone placeholder (venue-dependent; edit to your venue). */
export const DEFAULT_ROXZONE: RoxzoneInput = {
  mode: 'time',
  entrySec: 15,
  exitSec: 15,
  transitionSec: 10,
  congestionSec: 30,
  distancePerStationM: [60, 60, 60, 60, 60, 60, 60, 60],
  movePaceSecPerKm: null,
  venueId: null,
}

export function createPlan(
  divisionId: DivisionId,
  opts: { runPaceSec?: number; stationBases?: Partial<Record<StationId, number>>; roxzone?: RoxzoneInput } = {},
): RacePlan {
  const division = cloneDivision(divisionId)
  const pace = opts.runPaceSec ?? DEMO_RUN_PACE
  const stations = Object.fromEntries(
    STATION_IDS.map((id): [StationId, StationInput] => [
      id,
      {
        baseSec: opts.stationBases?.[id] ?? DEMO_STATION_BASES[id],
        loadKg: division.stations[id].loadKg,
        quantity: division.stations[id].quantity,
        breaks: 0,
        restPerBreakSec: 0,
        fatigueAdjPct: 0,
        overrideSec: null,
      },
    ]),
  ) as Record<StationId, StationInput>
  return {
    division,
    runs: Array.from({ length: 8 }, () => ({ basePaceSec: pace, fatigueAdjPct: 0, decayPct: 0, overrideSec: null })),
    stations,
    roxzone: structuredClone(opts.roxzone ?? DEFAULT_ROXZONE),
    controls: defaultControls(),
    athlete: defaultAthlete(),
    model: structuredClone(DEFAULT_MODEL),
  }
}

/** Switch division, keeping the athlete's base times but resetting loads/quantities to the new standard. */
export function changeDivision(plan: RacePlan, divisionId: DivisionId): RacePlan {
  const division = cloneDivision(divisionId)
  const next = structuredClone(plan)
  next.division = division
  for (const id of STATION_IDS) {
    next.stations[id].loadKg = division.stations[id].loadKg
    next.stations[id].quantity = division.stations[id].quantity
  }
  return next
}

export function clonePlan(plan: RacePlan): RacePlan {
  return structuredClone(plan)
}

/** Set every run's base pace at once (used by the global running control). */
export function setAllRunPaces(plan: RacePlan, paceSec: number): RacePlan {
  const next = clonePlan(plan)
  next.runs.forEach((r) => (r.basePaceSec = paceSec))
  return next
}

/**
 * Calculator linked to tests: fitness values (run base paces, station base times, personal fatigue
 * factors, heart-rate factors) come from the prediction built from tests; everything the athlete set in the calculator
 * (what-if sliders, overrides, breaks, rest, per-segment adjustments, loads, Roxzone, pacing,
 * recovery capacity) is kept.
 */
export function linkPlanToPrediction(userPlan: RacePlan, predicted: RacePlan): RacePlan {
  const p = clonePlan(userPlan)
  p.runs.forEach((r, i) => (r.basePaceSec = predicted.runs[i].basePaceSec))
  for (const id of Object.keys(p.stations) as (keyof RacePlan['stations'])[]) p.stations[id].baseSec = predicted.stations[id].baseSec
  p.athlete = {
    ...p.athlete,
    fatigueSensitivity: predicted.athlete.fatigueSensitivity,
    enduranceFactor: predicted.athlete.enduranceFactor,
    runTransitionFactor: [...predicted.athlete.runTransitionFactor],
    runDurability: predicted.athlete.runDurability,
    systemicLoadFactor: predicted.athlete.systemicLoadFactor ? { ...predicted.athlete.systemicLoadFactor } : undefined,
    hrRecovery: predicted.athlete.hrRecovery,
  }
  return p
}
