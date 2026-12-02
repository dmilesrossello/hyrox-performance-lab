/** Athlete data records: profile, fitness tests, race / simulation results. */
import type { DivisionId, StationId } from './standards'

export type Sex = 'male' | 'female' | 'other'

export interface AthleteProfile {
  name: string
  sex: Sex
  birthYear: number | null
  bodyMassKg: number | null
  divisionId: DivisionId
  /** Optional goal finish time (s). */
  targetSec: number | null
}

export type TestCategory = 'run_tt' | 'intervals' | 'hybrid_run' | 'station' | 'stage_sim' | 'custom'

export interface TestRecord {
  id: string
  /** ISO date yyyy-mm-dd */
  date: string
  category: TestCategory
  /** run_tt: distance in m (1000/3000/5000/10000 or other). station: distance or reps. */
  distanceM: number | null
  reps: number | null
  stationId: StationId | null
  /** hybrid_run: the station performed immediately before the 1 km run. */
  afterStationId: StationId | null
  /** Total result time (s). For intervals: average rep time. */
  resultSec: number
  /** intervals: individual split times (s). */
  splitsSec: number[]
  loadKg: number | null
  /** Rest between efforts (s), e.g. interval recovery. */
  restSec: number | null
  condition: 'fresh' | 'fatigued'
  avgHr: number | null
  maxHr: number | null
  customName: string
  notes: string
  /** Durability metrics from a watch file (FIT upload). */
  fit?: FitMetrics
}

export interface FitMetrics {
  fileName: string
  /** Pa:HR aerobic decoupling, first vs second half (%). */
  decouplingPct: number | null
  /** Drop in speed per heartbeat from first to last run laps (%). */
  cardiacDriftPct: number | null
  /** Pace fade, last two vs first two run laps (%). */
  fadePct: number | null
  /** Benchmark workouts: average heart rate in each station and each run (recorded for analysis). */
  stationHr?: Partial<Record<StationId, number>>
  runHr?: (number | null)[]
  /** Highest heart rate in the file (bpm). The prediction uses your highest across files as HRmax. */
  hrMaxBpm?: number | null
  /** Average heart rate of the steady moving data used for decoupling (bpm). */
  steadyHr?: number | null
  /** Minutes of steady moving data used for decoupling. */
  steadyMin?: number | null
  /** Speed change between the halves of that steady data (%). Large = not a steady effort. */
  steadySpeedChangePct?: number | null
  /** Continuous runs only: metres per minute per heartbeat over the steady data (Friel's efficiency factor). */
  efficiency?: number | null
  /** Average heart-rate drop in the first 60 s of rest after hard efforts (bpm). */
  hrRecoveryBpm?: number | null
  /** Number of efforts behind hrRecoveryBpm. */
  hrRecoveryCount?: number
}

export interface RaceRecord {
  id: string
  date: string
  kind: 'race' | 'simulation'
  name: string
  divisionId: DivisionId
  totalSec: number
  /** Optional detailed splits. */
  runSplitsSec: (number | null)[]
  stationSplitsSec: Partial<Record<StationId, number | null>>
  roxzoneSec: number | null
  notes: string
}

export interface PredictionSnapshot {
  id: string
  date: string
  label: string
  divisionId: DivisionId
  realisticSec: number
  optimisticSec: number
  conservativeSec: number
  runSec: number
  stationSec: number
  roxzoneSec: number
  /** Saved automatically (accuracy study) rather than by hand. */
  auto?: boolean
  /** White paper / model version that produced it. */
  modelVersion?: string
  dataQualityScore?: number
  testCount?: number
  raceCount?: number
  /** Every segment: realistic time and P10-P90 range (s). */
  segments?: { key: string; p50: number; p10: number; p90: number }[]
}

export function newId(prefix = 'id'): string {
  const rnd = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}${rnd}`
}

export function emptyTest(category: TestCategory, date: string): TestRecord {
  return {
    id: newId('test'),
    date,
    category,
    distanceM: null,
    reps: null,
    stationId: null,
    afterStationId: null,
    resultSec: 0,
    splitsSec: [],
    loadKg: null,
    restSec: null,
    condition: 'fresh',
    avgHr: null,
    maxHr: null,
    customName: '',
    notes: '',
  }
}

export function testLabel(t: TestRecord, stationName: (id: StationId) => string): string {
  switch (t.category) {
    case 'run_tt':
      return `${(t.distanceM ?? 0) / 1000} km time trial`
    case 'intervals':
      return `${t.splitsSec.length || 8} x 1 km intervals`
    case 'hybrid_run':
      return t.afterStationId ? `1 km after ${stationName(t.afterStationId)}` : '1 km hybrid run'
    case 'station':
      return t.stationId ? stationName(t.stationId) : 'Station test'
    case 'stage_sim':
      return `${Math.floor(t.splitsSec.length / 2)}-stage benchmark workout`
    case 'custom':
      return t.customName || 'Custom test'
  }
}

/** Key used to group tests of the same kind for history charts. */
export function testKey(t: TestRecord): string {
  switch (t.category) {
    case 'run_tt':
      return `run_tt:${t.distanceM}`
    case 'intervals':
      return 'intervals'
    case 'hybrid_run':
      return `hybrid:${t.afterStationId}`
    case 'station':
      return `station:${t.stationId}`
    case 'stage_sim':
      return `stage_sim:${Math.floor(t.splitsSec.length / 2)}`
    case 'custom':
      return `custom:${t.customName.trim().toLowerCase()}`
  }
}
