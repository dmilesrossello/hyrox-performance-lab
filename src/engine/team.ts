/**
 * Doubles team prediction from two individual athletes.
 *
 * Assumptions (all editable or documented in docs/METHODOLOGY.md):
 *  - Runs: partners must run together, so each 1 km is run at the pace of the slower partner
 *    (per run, after that partner's own fatigue). The team plan takes the slower base pace and
 *    the higher fatigue factors of the two.
 *  - Stations: work is shared. If A alone needs a s and B alone needs b s, splitting the work so
 *    both are busy for the same time gives a combined solo-equivalent of 2ab / (a + b) (harmonic
 *    mean); the faster partner takes b / (a + b) of the work. Uneven splits cost time (less rest). The race model then applies the
 *    doubles station factor (default 0.6) to that, which covers changeovers and the higher
 *    intensity of short alternating bouts. A share override moves work from the optimal split and
 *    costs time accordingly.
 *  - Roxzone: one team Roxzone (venue metres or direct times).
 */
import { evaluateRace, scaledStationBase, type RaceResult } from './race'
import { changeDivision, clonePlan } from './plan'
import type { RacePlan, RoxzoneInput } from './model'
import { STATION_IDS, cloneDivision, type DivisionId, type StationId } from './standards'

export interface TeamSettings {
  name: string
  memberIds: [string, string]
  divisionId: DivisionId
  roxzone: RoxzoneInput | null
  /** Share of each station done by the first member (0-1). Missing = optimal split. */
  shareA: Partial<Record<StationId, number>>
  targetSec: number | null
}

export interface MemberInput {
  name: string
  /** The member's predicted individual plan (from their tests). */
  plan: RacePlan
  realisticSec: number
  optimisticSec: number
  conservativeSec: number
}

export interface TeamStation {
  id: StationId
  /** Solo time of each member at the team division's standard (s, fresh). */
  aSoloSec: number
  bSoloSec: number
  optimalShareA: number
  shareA: number
  /** Team station time in the race, including fatigue. */
  teamSec: number
  /** Time each member spends working, in the race. */
  aWorkSec: number
  bWorkSec: number
}

export interface TeamRun {
  index: number
  aSec: number
  bSec: number
  teamSec: number
  limiter: 'a' | 'b' | 'even'
}

export interface TeamPrediction {
  plan: RacePlan
  result: RaceResult
  realisticSec: number
  optimisticSec: number
  conservativeSec: number
  stations: TeamStation[]
  runs: TeamRun[]
  /** Each member's own race in the doubles format (used to find the pace limiter per run). */
  aDoubles: RaceResult
  bDoubles: RaceResult
}

/** A member's fresh solo station time at another division's standard. */
export function soloAtStandard(plan: RacePlan, id: StationId, divisionId: DivisionId): number {
  const target = cloneDivision(divisionId).stations[id]
  const own = plan.division.stations[id]
  let t = scaledStationBase(plan, id)
  if (own.loadKg && target.loadKg) t *= Math.pow(target.loadKg / own.loadKg, plan.model.loadExponent[id])
  if (own.quantity > 0 && target.quantity > 0) t *= Math.pow(target.quantity / own.quantity, plan.model.quantityExponent[id])
  return t
}

/** Extra time per unit of work imbalance between partners (less rest for whoever does more). Assumption. */
export const IMBALANCE_PENALTY = 0.5

/**
 * Solo-equivalent time of the pair for a share s done by A: A works s*a, B works (1-s)*b, in turn,
 * so the station takes s*a + (1-s)*b of work. Splitting so both work the same time (s = b/(a+b))
 * gives the harmonic mean 2ab/(a+b) and equal rest. Any other split is penalised by the work
 * imbalance, since the busier partner gets less rest. The race model then applies the doubles
 * station factor to this solo-equivalent.
 */
export function pairSoloEquivalent(a: number, b: number, shareA: number): number {
  const s = Math.min(1, Math.max(0, shareA))
  const wa = s * a
  const wb = (1 - s) * b
  return (wa + wb) * (1 + IMBALANCE_PENALTY * Math.abs(wa - wb) / (wa + wb))
}

export function predictTeam(a: MemberInput, b: MemberInput, team: TeamSettings): TeamPrediction {
  const div = team.divisionId
  const aPlan = changeDivision(a.plan, div)
  const bPlan = changeDivision(b.plan, div)
  // each member's own race in this format, with their own fresh times at the team standard
  for (const id of STATION_IDS) {
    aPlan.stations[id].baseSec = soloAtStandard(a.plan, id, div)
    bPlan.stations[id].baseSec = soloAtStandard(b.plan, id, div)
  }
  if (team.roxzone) {
    aPlan.roxzone = structuredClone(team.roxzone)
    bPlan.roxzone = structuredClone(team.roxzone)
  }
  const aDoubles = evaluateRace(aPlan)
  const bDoubles = evaluateRace(bPlan)

  const plan = clonePlan(aPlan)
  plan.runs.forEach((r, i) => (r.basePaceSec = Math.max(aPlan.runs[i].basePaceSec, bPlan.runs[i].basePaceSec)))
  plan.athlete = {
    ...plan.athlete,
    fatigueSensitivity: Math.max(aPlan.athlete.fatigueSensitivity, bPlan.athlete.fatigueSensitivity),
    enduranceFactor: Math.max(aPlan.athlete.enduranceFactor, bPlan.athlete.enduranceFactor),
    recoveryCapacity: Math.min(aPlan.athlete.recoveryCapacity, bPlan.athlete.recoveryCapacity),
    runTransitionFactor: aPlan.athlete.runTransitionFactor.map((f, i) => Math.max(f, bPlan.athlete.runTransitionFactor[i])),
  }
  const shares: Record<string, { a: number; b: number; opt: number; s: number }> = {}
  for (const id of STATION_IDS) {
    const sa = aPlan.stations[id].baseSec
    const sb = bPlan.stations[id].baseSec
    const opt = sb / (sa + sb)
    const s = team.shareA[id] ?? opt
    shares[id] = { a: sa, b: sb, opt, s }
    plan.stations[id].baseSec = pairSoloEquivalent(sa, sb, s)
  }
  const result = evaluateRace(plan)

  const stations: TeamStation[] = STATION_IDS.map((id, i) => {
    const sh = shares[id]
    const teamSec = result.stations[i].timeSec
    const aWork = sh.s * sh.a
    const bWork = (1 - sh.s) * sh.b
    const k = teamSec / Math.max(1e-9, aWork + bWork)
    return { id, aSoloSec: sh.a, bSoloSec: sh.b, optimalShareA: sh.opt, shareA: sh.s, teamSec, aWorkSec: aWork * k, bWorkSec: bWork * k }
  })
  const runs: TeamRun[] = result.runs.map((r, i) => {
    const as = aDoubles.runs[i].timeSec
    const bs = bDoubles.runs[i].timeSec
    const teamSec = Math.max(r.timeSec, as, bs)
    return { index: i, aSec: as, bSec: bs, teamSec, limiter: Math.abs(as - bs) < 2 ? 'even' : as > bs ? 'a' : 'b' }
  })

  // Range: carry over the members' relative uncertainty (average of the two), around the team time.
  const rel = (m: MemberInput, x: number) => x / m.realisticSec
  const realisticSec = result.totals.totalSec + runs.reduce((acc, r, i) => acc + (r.teamSec - result.runs[i].timeSec), 0)
  const optimisticSec = realisticSec * (rel(a, a.optimisticSec) + rel(b, b.optimisticSec)) / 2
  const conservativeSec = realisticSec * (rel(a, a.conservativeSec) + rel(b, b.conservativeSec)) / 2

  return { plan, result, realisticSec, optimisticSec, conservativeSec, stations, runs, aDoubles, bDoubles }
}

export function defaultTeam(memberIds: [string, string]): TeamSettings {
  return { name: 'D-Molition', memberIds, divisionId: 'doublesMen', roxzone: null, shareA: {}, targetSec: null }
}
