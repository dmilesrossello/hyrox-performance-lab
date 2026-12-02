/**
 * Persisted application data. Versioned so future migrations (or a cloud backend) can upgrade it.
 */
import { createPlan, DEFAULT_ROXZONE, DEMO_RUN_PACE, DEMO_STATION_BASES } from '../engine/plan'
import { buildPlanFromTests } from '../engine/prediction'
import type { RoxzoneInput } from '../engine/model'
import type { StationId } from '../engine/standards'
import type { RacePlan } from '../engine/model'
import { emptyTest, newId, type AthleteProfile, type PredictionSnapshot, type RaceRecord, type TestRecord } from '../engine/records'
import type { Scenario } from '../engine/scenarios'
import type { BenchmarkDataset } from '../engine/benchmarks'
import type { Venue } from '../engine/venues'
import { defaultTeam, type TeamSettings } from '../engine/team'
import type { DivisionId } from '../engine/standards'

export const SCHEMA_VERSION = 1

export interface AppSettings {
  useCalibration: boolean
  benchmarkAgeGroup: string | null
  /** Calculator fitness values follow the prediction from tests. */
  linkCalculator: boolean
}

/** Manual estimates used by the prediction engine wherever no test exists (never auto-modified). */
export interface ManualEstimates {
  runPaceSec: number
  stationBases: Record<StationId, number>
  roxzone: RoxzoneInput
}

export interface AppData {
  version: number
  profile: AthleteProfile
  /** The plan shown in the race calculator. */
  activePlan: RacePlan
  manual: ManualEstimates
  tests: TestRecord[]
  races: RaceRecord[]
  scenarios: Scenario[]
  predictions: PredictionSnapshot[]
  customBenchmarks: BenchmarkDataset
  /** User-measured or imported venue profiles (override built-in ones with the same id). */
  venues: Venue[]
  settings: AppSettings
}

const today = () => new Date().toISOString().slice(0, 10)

/** Note carried by every example test, so the app can tell example data from the athlete's own. */
export const EXAMPLE_NOTE = 'Example from the brief: replace with your own results.'

/** Example tests matching the product brief, so the app opens with a working prediction. */
export function demoTests(): TestRecord[] {
  const d = today()
  const mk = (p: Partial<TestRecord> & Pick<TestRecord, 'category' | 'resultSec'>): TestRecord => ({
    ...emptyTest(p.category, d),
    ...p,
    notes: EXAMPLE_NOTE,
  })
  return [
    mk({ category: 'run_tt', distanceM: 5000, resultSec: 22 * 60 }),
    mk({ category: 'run_tt', distanceM: 1000, resultSec: 240 }),
    mk({ category: 'station', stationId: 'skierg', distanceM: 1000, resultSec: 255 }),
    mk({ category: 'station', stationId: 'row', distanceM: 1000, resultSec: 230 }),
    mk({ category: 'station', stationId: 'wallBalls', reps: 100, loadKg: 6, resultSec: 270 }),
  ]
}

export function defaultData(): AppData {
  const profile: AthleteProfile = { name: '', sex: 'male', birthYear: null, bodyMassKg: null, divisionId: 'menOpen', targetSec: 85 * 60 }
  const tests = demoTests()
  const plan = buildPlanFromTests(createPlan('menOpen'), tests, today()).plan
  return {
    version: SCHEMA_VERSION,
    profile,
    activePlan: plan,
    manual: defaultManual(),
    tests,
    races: [],
    scenarios: [
      { id: newId('scn'), name: 'A - Current fitness', notes: '', createdAt: today(), updatedAt: today(), plan: structuredClone(plan) },
    ],
    predictions: [],
    customBenchmarks: { sources: [], entries: [] },
    venues: [],
    settings: { useCalibration: true, benchmarkAgeGroup: null, linkCalculator: true },
  }
}

export function defaultManual(): ManualEstimates {
  return { runPaceSec: DEMO_RUN_PACE, stationBases: { ...DEMO_STATION_BASES }, roxzone: { ...DEFAULT_ROXZONE } }
}

/** Upgrade older data shapes. Unknown or broken data falls back to defaults field by field. */
export function migrate(raw: unknown): AppData {
  const base = defaultData()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Partial<AppData>
  const data: AppData = {
    version: SCHEMA_VERSION,
    profile: { ...base.profile, ...(r.profile ?? {}) },
    activePlan: isPlan(r.activePlan) ? mergePlan(r.activePlan) : base.activePlan,
    manual: {
      ...defaultManual(),
      ...(r.manual ?? {}),
      stationBases: { ...DEMO_STATION_BASES, ...(r.manual?.stationBases ?? {}) },
      roxzone: { ...DEFAULT_ROXZONE, ...(r.manual?.roxzone ?? {}) },
    },
    tests: Array.isArray(r.tests) ? r.tests.map((t) => ({ ...emptyTest(t.category ?? 'custom', t.date ?? today()), ...t })) : base.tests,
    races: Array.isArray(r.races) ? r.races : [],
    scenarios: Array.isArray(r.scenarios) ? r.scenarios.filter((s) => isPlan(s.plan)).map((s) => ({ ...s, plan: mergePlan(s.plan) })) : base.scenarios,
    predictions: Array.isArray(r.predictions) ? r.predictions : [],
    customBenchmarks: r.customBenchmarks && Array.isArray(r.customBenchmarks.sources) ? r.customBenchmarks : base.customBenchmarks,
    venues: Array.isArray(r.venues) ? r.venues : [],
    settings: { ...base.settings, ...(r.settings ?? {}) },
  }
  return data
}

function isPlan(p: unknown): p is RacePlan {
  return !!p && typeof p === 'object' && Array.isArray((p as RacePlan).runs) && !!(p as RacePlan).stations && !!(p as RacePlan).division
}

/** Fill in any fields added to RacePlan after the data was saved. */
function mergePlan(p: RacePlan): RacePlan {
  const fresh = createPlan(p.division?.id ?? 'menOpen')
  return {
    ...fresh,
    ...p,
    controls: { ...fresh.controls, ...p.controls, stationDeltaSec: { ...fresh.controls.stationDeltaSec, ...(p.controls?.stationDeltaSec ?? {}) } },
    athlete: { ...fresh.athlete, ...p.athlete },
    model: { ...fresh.model, ...p.model },
    roxzone: { ...fresh.roxzone, ...p.roxzone },
  }
}

// ---------------------------------------------------------------------------------------------
// Workspace: several athletes, each with their own data, plus a doubles team built from two.
// ---------------------------------------------------------------------------------------------

export const WORKSPACE_VERSION = 2

export interface AthleteEntry {
  id: string
  data: AppData
}

export interface Workspace {
  version: number
  /** Athlete id, or 'team' for the team view. */
  activeId: string
  athletes: AthleteEntry[]
  team: TeamSettings
  /** Doubles team: automatic and saved predictions, and logged team results (accuracy study). */
  teamSnapshots: PredictionSnapshot[]
  teamResults: RaceRecord[]
}

export const TEAM_ID = 'team'

export function athleteData(name: string): AppData {
  const d = defaultData()
  d.profile.name = name
  return d
}

export function defaultWorkspace(first?: AppData): Workspace {
  const danny = first ?? athleteData('Danny')
  if (!danny.profile.name) danny.profile.name = 'Danny'
  return {
    version: WORKSPACE_VERSION,
    activeId: 'danny',
    athletes: [
      { id: 'danny', data: danny },
      { id: 'diego', data: athleteData('Diego') },
    ],
    team: defaultTeam(['danny', 'diego']),
    teamSnapshots: [],
    teamResults: [],
  }
}

/** Accept a v2 workspace, or wrap single-athlete (v1) data as the first athlete. */
export function migrateWorkspace(raw: unknown): Workspace {
  if (!raw || typeof raw !== 'object') return defaultWorkspace()
  const r = raw as Partial<Workspace> & { profile?: unknown }
  if (!Array.isArray(r.athletes)) return defaultWorkspace(r.profile ? migrate(raw) : undefined)
  const athletes = r.athletes
    .filter((a): a is AthleteEntry => !!a && typeof a.id === 'string')
    .map((a) => ({ id: a.id, data: migrate(a.data) }))
  if (athletes.length < 2) return defaultWorkspace(athletes[0]?.data)
  const ids = athletes.map((a) => a.id)
  const t = { ...defaultTeam([ids[0], ids[1]]), ...(r.team ?? {}) }
  if (!t.memberIds || !t.memberIds.every((id) => ids.includes(id))) t.memberIds = [ids[0], ids[1]]
  return {
    version: WORKSPACE_VERSION,
    activeId: r.activeId === TEAM_ID || ids.includes(r.activeId ?? '') ? r.activeId! : ids[0],
    athletes,
    team: { ...t, shareA: { ...(t.shareA ?? {}) }, divisionId: (t.divisionId ?? 'doublesMen') as DivisionId },
    teamSnapshots: Array.isArray(r.teamSnapshots) ? r.teamSnapshots : [],
    teamResults: Array.isArray(r.teamResults) ? r.teamResults : [],
  }
}
