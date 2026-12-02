/**
 * Race evaluation: turns a RacePlan into 16 segment times + Roxzone, applying the fatigue model.
 * Pure function, no UI dependencies.
 */
import {
  type FatigueDim,
  type FatigueVector,
  type RacePlan,
  type SegmentType,
  PACING_PROFILES,
} from './model'
import { STATION_IDS, STATION_META, type StationId } from './standards'
import { clamp } from './time'

export interface SegmentResult {
  key: string
  kind: 'run' | 'station'
  /** 0..7 */
  index: number
  stationId?: StationId
  name: string
  /** Base time after deltas, load/quantity scaling and pacing, before fatigue (s). */
  baseSec: number
  fatiguePct: number
  fatigueSec: number
  restSec: number
  timeSec: number
  overridden: boolean
  /** Runs only. */
  paceSecPerKm?: number
  /** Fatigue state when the segment starts. */
  fatigueBefore: FatigueVector
  /** Cumulative race clock at segment end (includes Roxzone). */
  clockSec: number
}

export interface RaceTotals {
  runSec: number
  stationSec: number
  roxzoneSec: number
  totalSec: number
  avgRunPaceSec: number
  avgStationSec: number
  runShare: number
  stationShare: number
  roxzoneShare: number
}

export interface RaceResult {
  segments: SegmentResult[]
  runs: SegmentResult[]
  stations: SegmentResult[]
  roxzonePerStationSec: number
  /** Roxzone time attributed to each of the 8 stations (in + out + transition). */
  roxzoneByStationSec: number[]
  roxzoneCongestionSec: number
  totals: RaceTotals
  /** Fatigue state after each segment, 16 entries. */
  fatigueTrace: FatigueVector[]
}

const DIMS: FatigueDim[] = ['legs', 'grip', 'systemic']

/** Station time scaled from the division standard to the plan's load and quantity. */
export function scaledStationBase(plan: RacePlan, id: StationId): number {
  const st = plan.stations[id]
  const std = plan.division.stations[id]
  let t = st.baseSec
  if (std.loadKg && st.loadKg && st.loadKg > 0) {
    t *= Math.pow(st.loadKg / std.loadKg, plan.model.loadExponent[id])
  }
  if (std.quantity > 0 && st.quantity > 0) {
    t *= Math.pow(st.quantity / std.quantity, plan.model.quantityExponent[id])
  }
  return t
}

/** Roxzone pace (s/km) used in distance mode. */
export function roxzoneMovePace(plan: RacePlan): number {
  const r = plan.roxzone
  if (r.movePaceSecPerKm != null) return r.movePaceSecPerKm
  const runPace = plan.runs[0].basePaceSec + plan.controls.runPaceDeltaSec
  return runPace * (1 + plan.model.roxzonePacePenaltyPct / 100) * (r.roxzoneSpeedFactor ?? 1)
}

/** Roxzone seconds per station, including the global what-if delta spread evenly. */
export function roxzoneByStation(plan: RacePlan): number[] {
  const r = plan.roxzone
  const delta = plan.controls.roxzoneDeltaSec / 8
  const pace = roxzoneMovePace(plan)
  return Array.from({ length: 8 }, (_, i) => {
    const base =
      r.mode === 'distance'
        ? ((r.distancePerStationM[i] ?? r.distancePerStationM[0] ?? 0) / 1000) * pace + r.transitionSec
        : r.entrySec + r.exitSec + r.transitionSec
    return Math.max(0, base + delta)
  })
}

export function pacingOffsets(plan: RacePlan): number[] {
  const p = plan.controls.pacing
  return p === 'custom' ? plan.controls.customPacingPct : PACING_PROFILES[p]
}

export function evaluateRace(plan: RacePlan): RaceResult {
  const { model, controls, athlete } = plan
  const recovery = athlete.recoveryCapacity * (athlete.hrRecovery ?? 1)
  const retention: FatigueVector = {
    legs: Math.pow(model.retention.legs, recovery),
    grip: Math.pow(model.retention.grip, recovery),
    systemic: Math.pow(model.retention.systemic, recovery),
  }
  const offsets = pacingOffsets(plan)
  const doubles = plan.division.format === 'doubles'
  const runDistKm = plan.division.runDistanceM / 1000

  const roxByStation = roxzoneByStation(plan)
  const roxPerStation = roxByStation.reduce((a, b) => a + b, 0) / 8
  const roxCongestion = Math.max(0, plan.roxzone.congestionSec)

  let F: FatigueVector = { legs: 0, grip: 0, systemic: 0 }
  const segments: SegmentResult[] = []
  const trace: FatigueVector[] = []
  let clock = 0

  const slowdownPct = (type: SegmentType, mult: number): number => {
    const s = model.susceptibility[type]
    const raw = DIMS.reduce((acc, d) => acc + s[d] * F[d], 0) * mult
    return clamp(raw, 0, model.maxSlowdownPct)
  }

  const addLoad = (type: SegmentType, workSec: number, intensity: number) => {
    const l = model.load[type]
    const hrCost = athlete.systemicLoadFactor?.[type] ?? 1
    const minutes = workSec / 60
    const next: FatigueVector = { legs: 0, grip: 0, systemic: 0 }
    for (const d of DIMS) {
      const endurance = d === 'systemic' ? athlete.enduranceFactor * hrCost : 1
      next[d] = F[d] * retention[d] + l[d] * minutes * intensity * endurance
    }
    F = next
  }

  for (let i = 0; i < 8; i++) {
    // ---- Run i ----
    const run = plan.runs[i]
    const basePace = Math.max(60, run.basePaceSec + controls.runPaceDeltaSec)
    const pacedPace = basePace * (1 + (offsets[i] ?? 0) / 100 + run.decayPct / 100)
    const runMult =
      controls.globalFatigue *
      controls.runFatigue *
      athlete.fatigueSensitivity *
      (athlete.runTransitionFactor[i] ?? 1) *
      Math.pow(athlete.runDurability ?? 1, i / 3.5) *
      Math.max(0, 1 + run.fatigueAdjPct / 100)
    const runFatigueBefore = { ...F }
    const rPct = slowdownPct('run', runMult)
    const runBase = pacedPace * runDistKm
    const runComputed = runBase * (1 + rPct / 100)
    const runTime = run.overrideSec ?? runComputed
    // Intensity: running faster than base pace costs more.
    const intensity = Math.pow(basePace / Math.max(1, pacedPace), model.intensityExponent)
    addLoad('run', runTime, intensity)
    clock += runTime
    segments.push({
      key: `run${i + 1}`,
      kind: 'run',
      index: i,
      name: `Run ${i + 1}`,
      baseSec: runBase,
      fatiguePct: run.overrideSec == null ? rPct : 0,
      fatigueSec: run.overrideSec == null ? runComputed - runBase : 0,
      restSec: 0,
      timeSec: runTime,
      overridden: run.overrideSec != null,
      paceSecPerKm: runTime / runDistKm,
      fatigueBefore: runFatigueBefore,
      clockSec: clock,
    })
    trace.push({ ...F })

    // ---- Station i ----
    const id = STATION_IDS[i]
    const st = plan.stations[id]
    let base = Math.max(1, scaledStationBase(plan, id) + controls.stationDeltaSec[id])
    if (doubles) base *= model.doublesStationFactor
    const stMult =
      controls.globalFatigue *
      controls.stationFatigue *
      athlete.fatigueSensitivity *
      Math.max(0, 1 + st.fatigueAdjPct / 100)
    const stFatigueBefore = { ...F }
    const sPct = slowdownPct(id, stMult)
    const work = base * (1 + sPct / 100)
    const rest = Math.max(0, st.breaks) * Math.max(0, st.restPerBreakSec) * controls.restMultiplier
    const computed = work + rest
    const time = st.overrideSec ?? computed
    // Doubles: each partner does roughly half the work; load scales with own working time.
    const ownWork = (st.overrideSec != null ? Math.max(0, st.overrideSec - rest) : work) * (doubles ? 0.5 / model.doublesStationFactor : 1)
    addLoad(id, ownWork, 1)
    // Breaks allow partial recovery: treat each break as an extra retention step proportional to rest time.
    if (rest > 0) {
      const restSteps = rest / 60
      for (const d of DIMS) F[d] *= Math.pow(retention[d], restSteps * 0.5)
    }
    clock += roxByStation[i] + time
    segments.push({
      key: id,
      kind: 'station',
      index: i,
      stationId: id,
      name: STATION_META[id].name,
      baseSec: base,
      fatiguePct: st.overrideSec == null ? sPct : 0,
      fatigueSec: st.overrideSec == null ? work - base : 0,
      restSec: st.overrideSec == null ? rest : 0,
      timeSec: time,
      overridden: st.overrideSec != null,
      fatigueBefore: stFatigueBefore,
      clockSec: clock,
    })
    trace.push({ ...F })
  }

  const runs = segments.filter((s) => s.kind === 'run')
  const stations = segments.filter((s) => s.kind === 'station')
  const runSec = runs.reduce((a, s) => a + s.timeSec, 0)
  const stationSec = stations.reduce((a, s) => a + s.timeSec, 0)
  const roxzoneSec = roxPerStation * 8 + roxCongestion
  const totalSec = runSec + stationSec + roxzoneSec
  // the last segment's clock excludes congestion; add it to the final clock for consistency
  segments[segments.length - 1].clockSec += roxCongestion

  return {
    segments,
    runs,
    stations,
    roxzonePerStationSec: roxPerStation,
    roxzoneByStationSec: roxByStation,
    roxzoneCongestionSec: roxCongestion,
    totals: {
      runSec,
      stationSec,
      roxzoneSec,
      totalSec,
      avgRunPaceSec: runSec / (8 * (plan.division.runDistanceM / 1000)),
      avgStationSec: stationSec / 8,
      runShare: runSec / totalSec,
      stationShare: stationSec / totalSec,
      roxzoneShare: roxzoneSec / totalSec,
    },
    fatigueTrace: trace,
  }
}

/**
 * Model-predicted slowdown (%) of a 1 km run performed immediately after a single station
 * done from a fresh state, with the athlete's endurance factor but no individual multipliers.
 * Used to compare against hybrid running tests.
 */
export function isolatedTransitionSlowdownPct(plan: RacePlan, id: StationId, stationSec: number): number {
  const { model, athlete } = plan
  const l = model.load[id]
  const minutes = stationSec / 60
  const F: FatigueVector = {
    legs: l.legs * minutes,
    grip: l.grip * minutes,
    systemic: l.systemic * minutes * athlete.enduranceFactor * (athlete.systemicLoadFactor?.[id] ?? 1),
  }
  const s = model.susceptibility.run
  return clamp(DIMS.reduce((acc, d) => acc + s[d] * F[d], 0), 0, model.maxSlowdownPct)
}
