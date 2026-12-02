/**
 * Model parameters and race-plan types.
 *
 * FATIGUE MODEL (see docs/METHODOLOGY.md for the full write-up)
 * -------------------------------------------------------------
 * Fatigue is tracked as a 3-dimensional state F = { legs, grip, systemic }.
 *  - Every segment ADDS load: load[segment][dim] x working minutes x intensity.
 *  - Between segments a fraction of each dimension is RETAINED: retention[dim] ^ recoveryCapacity.
 *  - Every segment is SLOWED by its susceptibility to the current state:
 *        slowdown% = sum_dim( susceptibility[segment][dim] x F[dim] ) x multipliers
 *
 * So a sled push (heavy leg load) slows the next run more than a SkiErg (upper body / systemic),
 * lunges and wall balls suffer from accumulated leg fatigue, the farmers carry suffers from grip
 * fatigue built on the SkiErg, sled pull and row, and running pace drifts with systemic load.
 *
 * IMPORTANT: the default coefficients below are MODEL ASSUMPTIONS. They were hand-tuned so that a
 * typical recreational athlete shows the qualitative pattern reported in the literature (runs after
 * the sled push, burpee broad jumps and lunges are among the slowest; Brandt et al. 2025 report runs
 * 5, 6 and 8 as the slowest in a simulated race). They are not fitted to a large dataset. Hybrid
 * running tests and logged races recalibrate them per athlete, and every value is editable in the app.
 */
import type { DivisionStandard, StationId } from './standards'

export type FatigueDim = 'legs' | 'grip' | 'systemic'
export type FatigueVector = Record<FatigueDim, number>
export type SegmentType = 'run' | StationId

export interface FatigueModelParams {
  /** Load added per working minute at nominal intensity. */
  load: Record<SegmentType, FatigueVector>
  /** % slowdown per unit of fatigue state. */
  susceptibility: Record<SegmentType, FatigueVector>
  /** Fraction of fatigue retained from one segment to the next (before recovery-capacity scaling). */
  retention: FatigueVector
  /** Cap on any single segment's fatigue slowdown (%). */
  maxSlowdownPct: number
  /** Exponent linking run intensity to load: load x (basePace / actualPace)^exponent. */
  intensityExponent: number
  /** Reference distance used to convert running tests into fresh HYROX running pace (km). */
  runReferenceDistanceKm: number
  /** Default Riegel exponent when fewer than 2 running time trials exist (Riegel 1981: 1.06). */
  defaultRiegelExponent: number
  /** Interval average pace -> race pace penalty (%), for 8x1 km sessions with rest. */
  intervalToRacePct: number
  /** A station test done fatigued is assumed this % slower than fresh. */
  fatiguedTestPenaltyPct: number
  /** Exponent for scaling a station time when test load differs from race load. */
  loadExponent: Record<StationId, number>
  /** Exponent for scaling a station time when test distance/reps differ from race standard. */
  quantityExponent: Record<StationId, number>
  /** Doubles: fraction of single-athlete station time (work split with partner + changeovers). */
  doublesStationFactor: number
  /** Distance-mode Roxzone: how much slower than run base pace you move through the Roxzone (%). */
  roxzonePacePenaltyPct: number
}

const v = (legs: number, grip: number, systemic: number): FatigueVector => ({ legs, grip, systemic })

export const DEFAULT_MODEL: FatigueModelParams = {
  load: {
    run: v(0.1, 0, 0.14),
    skierg: v(0.07, 0.21, 0.27),
    sledPush: v(1.2, 0.06, 0.3),
    sledPull: v(0.45, 0.42, 0.24),
    burpeeBroadJump: v(0.75, 0.06, 0.35),
    row: v(0.27, 0.18, 0.27),
    farmersCarry: v(0.18, 0.6, 0.15),
    sandbagLunges: v(0.95, 0.09, 0.24),
    wallBalls: v(0.42, 0.09, 0.3),
  },
  susceptibility: {
    run: v(1.6, 0, 1.0),
    skierg: v(0.3, 0.6, 0.8),
    sledPush: v(1.0, 0.1, 0.5),
    sledPull: v(0.6, 1.0, 0.5),
    burpeeBroadJump: v(1.0, 0.1, 0.8),
    row: v(0.6, 0.4, 0.8),
    farmersCarry: v(0.3, 1.6, 0.3),
    sandbagLunges: v(1.4, 0.2, 0.5),
    wallBalls: v(1.3, 0.3, 0.8),
  },
  retention: v(0.55, 0.75, 0.93),
  maxSlowdownPct: 60,
  intensityExponent: 2,
  runReferenceDistanceKm: 10,
  defaultRiegelExponent: 1.06,
  intervalToRacePct: 5,
  fatiguedTestPenaltyPct: 5,
  loadExponent: {
    skierg: 0,
    sledPush: 1.0,
    sledPull: 1.0,
    burpeeBroadJump: 0,
    row: 0,
    farmersCarry: 0.6,
    sandbagLunges: 0.4,
    wallBalls: 0.6,
  },
  quantityExponent: {
    skierg: 1.06,
    sledPush: 1.0,
    sledPull: 1.0,
    burpeeBroadJump: 1.05,
    row: 1.06,
    farmersCarry: 1.05,
    sandbagLunges: 1.05,
    wallBalls: 1.08,
  },
  doublesStationFactor: 0.6,
  roxzonePacePenaltyPct: 30,
}

export type PacingStrategy = 'even' | 'fastStart' | 'conservative' | 'progressive' | 'custom'

export const PACING_LABELS: Record<PacingStrategy, string> = {
  even: 'Consistent pacing',
  fastStart: 'Fast start, significant deterioration',
  conservative: 'Conservative start, strong finish',
  progressive: 'Progressive deterioration',
  custom: 'Custom pacing',
}

/** Pace offsets (% vs base pace, negative = faster) applied before fatigue, per run. */
export const PACING_PROFILES: Record<Exclude<PacingStrategy, 'custom'>, number[]> = {
  even: [0, 0, 0, 0, 0, 0, 0, 0],
  fastStart: [-6, -4, -2, 0, 0, 0, 0, 0],
  conservative: [4, 3, 2, 1, 0, 0, -1, -3],
  progressive: [0, 1, 2, 3, 4, 5, 6, 7],
}

export interface RunInput {
  /** Fresh pace for this run before any modifiers (s/km). */
  basePaceSec: number
  /** Scales the modelled fatigue for this run (+50 = 1.5x). */
  fatigueAdjPct: number
  /** Extra manual pace deterioration (%). */
  decayPct: number
  /** If set, replaces the computed time completely. */
  overrideSec: number | null
}

export interface StationInput {
  /** Fresh time at the division standard (s). */
  baseSec: number
  /** Load used in this plan (null = standard / not applicable). */
  loadKg: number | null
  /** Distance (m) or reps in this plan. */
  quantity: number
  breaks: number
  restPerBreakSec: number
  fatigueAdjPct: number
  overrideSec: number | null
}

export interface RoxzoneInput {
  /**
   * 'time'     : entry + exit + transition seconds per station.
   * 'distance' : venue Roxzone metres per station / Roxzone movement pace + transition seconds.
   */
  mode: 'time' | 'distance'
  /** Per station: run course -> station. */
  entrySec: number
  /** Per station: station -> run course. */
  exitSec: number
  /** Per station: set-up / transition inside the station area (both modes). */
  transitionSec: number
  /** Total extra time for congestion / inefficiency. */
  congestionSec: number
  /** Distance mode: Roxzone metres walked/jogged around each of the 8 stations (in + out). */
  distancePerStationM: number[]
  /** Distance mode: pace through the Roxzone (s/km). null = run 1 base pace x (1 + roxzonePacePenaltyPct). */
  movePaceSecPerKm: number | null
  /** Venue profile this Roxzone came from, if any. */
  venueId: string | null
  /** Internal multiplier on automatic Roxzone pace (used by what-if levers). */
  roxzoneSpeedFactor?: number
}

/** Multiply every Roxzone time component by f (f < 1 = faster). */
export function scaleRoxzone(r: RoxzoneInput, f: number): RoxzoneInput {
  return {
    ...r,
    entrySec: r.entrySec * f,
    exitSec: r.exitSec * f,
    transitionSec: r.transitionSec * f,
    congestionSec: r.congestionSec * f,
    movePaceSecPerKm: r.movePaceSecPerKm == null ? null : r.movePaceSecPerKm * f,
    // auto pace: scaling is applied through roxzoneSpeedFactor
    roxzoneSpeedFactor: (r.roxzoneSpeedFactor ?? 1) * f,
  }
}

export interface Controls {
  runPaceDeltaSec: number
  stationDeltaSec: Record<StationId, number>
  roxzoneDeltaSec: number
  /** 0.5 = low, 1 = moderate, 1.5+ = high */
  globalFatigue: number
  runFatigue: number
  stationFatigue: number
  restMultiplier: number
  pacing: PacingStrategy
  customPacingPct: number[]
}

export interface AthleteFactors {
  /** Individual fatigue sensitivity multiplier (1 = model default). */
  fatigueSensitivity: number
  /** Recovery capacity (1 = default; higher clears fatigue faster). */
  recoveryCapacity: number
  /** Aerobic endurance factor scaling systemic load (1 = default; lower = better endurance). */
  enduranceFactor: number
  /** Per-run fatigue multipliers from hybrid running tests (index 0..7, run 1 unused). */
  runTransitionFactor: number[]
  /**
   * Heart-rate durability (from aerobic decoupling in watch files, 1 = default). Late runs feel it
   * most: run i (0..7) has its fatigue multiplied by runDurability^(i / 3.5), so the average is ~x.
   */
  runDurability?: number
  /** Heart-rate cost per segment (from station / run heart rate in watch files): scales systemic load. */
  systemicLoadFactor?: Partial<Record<SegmentType, number>>
  /** Heart-rate recovery between efforts (from watch files): multiplies recoveryCapacity (1 = default). */
  hrRecovery?: number
}

export interface RacePlan {
  division: DivisionStandard
  runs: RunInput[]
  stations: Record<StationId, StationInput>
  roxzone: RoxzoneInput
  controls: Controls
  athlete: AthleteFactors
  model: FatigueModelParams
}

export function zeroStationRecord(): Record<StationId, number> {
  return { skierg: 0, sledPush: 0, sledPull: 0, burpeeBroadJump: 0, row: 0, farmersCarry: 0, sandbagLunges: 0, wallBalls: 0 }
}

export function defaultControls(): Controls {
  return {
    runPaceDeltaSec: 0,
    stationDeltaSec: zeroStationRecord(),
    roxzoneDeltaSec: 0,
    globalFatigue: 1,
    runFatigue: 1,
    stationFatigue: 1,
    restMultiplier: 1,
    pacing: 'even',
    customPacingPct: [0, 0, 0, 0, 0, 0, 0, 0],
  }
}

export function defaultAthlete(): AthleteFactors {
  return { fatigueSensitivity: 1, recoveryCapacity: 1, enduranceFactor: 1, runTransitionFactor: [1, 1, 1, 1, 1, 1, 1, 1] }
}

export function fatigueLabel(x: number): string {
  if (x < 0.75) return 'Low'
  if (x < 1.25) return 'Moderate'
  if (x < 1.6) return 'High'
  return 'Very high'
}
