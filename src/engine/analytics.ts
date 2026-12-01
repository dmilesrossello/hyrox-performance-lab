/** Analytics: improvement opportunities, fatigue cost, weakness vs benchmarks. */
import { improveRoxzone } from './levers'
import type { RacePlan } from './model'
import { clonePlan } from './plan'
import { evaluateRace, type RaceResult } from './race'
import { STATION_IDS, STATION_META, type StationId } from './standards'
import type { BenchmarkEntry } from './benchmarks'

export interface Opportunity {
  key: string
  name: string
  /** Total race time saved when this area's own time is cut by 60 s (includes fatigue knock-on). */
  savingPerMinuteSec: number
  /** Extra saving beyond the 60 s, from reduced fatigue later in the race. */
  knockOnSec: number
  /** Saving from a 1% improvement in this area. */
  savingPerPctSec: number
}

export function improvementOpportunities(plan: RacePlan): Opportunity[] {
  const base = evaluateRace(plan).totals.totalSec
  const out: Opportunity[] = []
  const totalOf = (p: RacePlan) => evaluateRace(p).totals.totalSec

  // Running: 60 s spread over 8 km = 7.5 s/km
  {
    const p = clonePlan(plan)
    p.runs.forEach((r) => (r.basePaceSec -= 7.5))
    const p1 = clonePlan(plan)
    p1.runs.forEach((r) => (r.basePaceSec *= 0.99))
    const saving = base - totalOf(p)
    out.push({ key: 'running', name: 'Running (all 8 km)', savingPerMinuteSec: saving, knockOnSec: saving - 60, savingPerPctSec: base - totalOf(p1) })
  }
  const current = evaluateRace(plan)
  for (const id of STATION_IDS) {
    const seg = current.stations.find((s) => s.stationId === id)!
    // cut the station's own final time by 60 s (or 40% if shorter) via its base time
    const cut = Math.min(60, seg.timeSec * 0.4)
    const ratio = seg.baseSec > 0 ? (seg.baseSec + seg.fatigueSec) / seg.baseSec : 1
    const p = clonePlan(plan)
    p.stations[id].baseSec = Math.max(1, p.stations[id].baseSec - cut / ratio)
    const p1 = clonePlan(plan)
    p1.stations[id].baseSec *= 0.99
    const saving = (base - totalOf(p)) * (60 / cut)
    out.push({ key: id, name: STATION_META[id].name, savingPerMinuteSec: saving, knockOnSec: saving - 60, savingPerPctSec: base - totalOf(p1) })
  }
  {
    const rox = current.totals.roxzoneSec
    const x = rox > 0 ? Math.min(0.9, 60 / rox) : 0
    const saving = x > 0 ? (base - totalOf(improveRoxzone(plan, x))) * (60 / (rox * x)) : 0
    out.push({ key: 'roxzone', name: 'Roxzone', savingPerMinuteSec: saving, knockOnSec: saving - 60, savingPerPctSec: rox * 0.01 })
  }
  return out.sort((a, b) => b.savingPerMinuteSec - a.savingPerMinuteSec)
}

export interface FatigueCost {
  stationId: StationId
  name: string
  ownSec: number
  /** Extra time this station causes in later segments through fatigue. */
  downstreamSec: number
}

/** How much later time each station costs through fatigue (its load removed from the model). */
export function fatigueCosts(plan: RacePlan): FatigueCost[] {
  const base = evaluateRace(plan)
  return STATION_IDS.map((id) => {
    const p = clonePlan(plan)
    p.model.load[id] = { legs: 0, grip: 0, systemic: 0 }
    const r = evaluateRace(p)
    const own = base.stations.find((s) => s.stationId === id)!.timeSec
    return { stationId: id, name: STATION_META[id].name, ownSec: own, downstreamSec: base.totals.totalSec - r.totals.totalSec }
  })
}

export interface WeaknessItem {
  key: string
  name: string
  athleteSec: number
  benchmarkSec: number | null
  benchmarkLabel: string | null
  /** athlete - benchmark (s). Positive = slower than benchmark. */
  gapSec: number | null
  gapPct: number | null
  /** Seconds lost through fatigue in this segment. */
  fatigueSec: number
  /** Extra time this segment causes later (stations only). */
  downstreamSec: number
}

/**
 * Weakness profile. Compares each segment with a benchmark when one exists for the division,
 * and always reports the model-based fatigue losses (which need no external data).
 */
export function weaknessProfile(plan: RacePlan, result: RaceResult, benchmarks: BenchmarkEntry[]): WeaknessItem[] {
  const costs = fatigueCosts(plan)
  const find = (metric: string) => benchmarks.find((b) => b.metric === metric)
  const items: WeaknessItem[] = []
  for (const s of result.segments) {
    const metric = s.kind === 'run' ? `run${s.index + 1}` : s.stationId!
    const b = find(metric)
    const gap = b ? s.timeSec - b.valueSec : null
    items.push({
      key: s.key,
      name: s.name,
      athleteSec: s.timeSec,
      benchmarkSec: b?.valueSec ?? null,
      benchmarkLabel: b ? b.label : null,
      gapSec: gap,
      gapPct: b && gap != null ? (gap / b.valueSec) * 100 : null,
      fatigueSec: s.fatigueSec,
      downstreamSec: s.kind === 'station' ? costs.find((c) => c.stationId === s.stationId)!.downstreamSec : 0,
    })
  }
  const rb = find('roxzone')
  items.push({
    key: 'roxzone',
    name: 'Roxzone',
    athleteSec: result.totals.roxzoneSec,
    benchmarkSec: rb?.valueSec ?? null,
    benchmarkLabel: rb?.label ?? null,
    gapSec: rb ? result.totals.roxzoneSec - rb.valueSec : null,
    gapPct: rb ? ((result.totals.roxzoneSec - rb.valueSec) / rb.valueSec) * 100 : null,
    fatigueSec: 0,
    downstreamSec: 0,
  })
  return items
}

/** Running pace profile: per run, base pace vs actual pace and slowdown. */
export function runDecayProfile(result: RaceResult) {
  const first = result.runs[0].timeSec
  return result.runs.map((r) => ({
    name: r.name,
    paceSec: r.paceSecPerKm!,
    basePaceSec: r.baseSec,
    fatiguePct: r.fatiguePct,
    vsRun1Pct: (r.timeSec / first - 1) * 100,
  }))
}
