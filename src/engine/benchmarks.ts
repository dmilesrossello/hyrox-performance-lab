/**
 * BENCHMARK DATABASE (modular)
 *
 * Every number here comes from a cited public source; nothing is invented. Each source is tagged:
 *  - 'official'     : published by HYROX itself
 *  - 'third-party'  : independent analysis of HYROX results
 *  - 'scientific'   : peer-reviewed study
 *  - 'estimated'    : user-entered or derived targets (not data)
 *
 * More sources can be added at runtime by importing a JSON file with the same shape
 * (see scripts/pyrox_benchmarks.py, which builds one from the open pyrox-client dataset).
 */
import type { DivisionId } from './standards'

export type BenchmarkKind = 'official' | 'third-party' | 'scientific' | 'estimated'
export type Statistic = 'median' | 'mean' | 'percentile' | 'median-or-mean'

export interface BenchmarkSource {
  id: string
  name: string
  kind: BenchmarkKind
  url: string
  retrieved: string
  sampleSize: string
  season: string
  notes: string
}

/** metric: 'total' | 'runTotal' | 'stationTotal' | 'roxzone' | 'run1'..'run8' | StationId */
export interface BenchmarkEntry {
  sourceId: string
  divisionId: DivisionId | 'mixed-sample'
  ageGroup: string | null
  metric: string
  valueSec: number
  statistic: Statistic
  percentile: number | null
  label: string
}

export interface BenchmarkDataset {
  sources: BenchmarkSource[]
  entries: BenchmarkEntry[]
}

const min = (m: number) => Math.round(m * 60)
const hms = (h: number, m: number, s: number) => h * 3600 + m * 60 + s

export const BUILTIN_SOURCES: BenchmarkSource[] = [
  {
    id: 'boxlife-pyrox-2026',
    name: 'Box Life Magazine: 700,000 HYROX results analysed (data: pyrox-client)',
    kind: 'third-party',
    url: 'https://boxlifemagazine.com/700000-hyrox-results-analysed-here-is-exactly-where-your-finish-time-actually-ranks/',
    retrieved: '2026-12-01',
    sampleSize: '~700,000 results',
    season: 'Not stated (article dated 2026-09-18)',
    notes:
      'Finish times per division only. The article heading says "median", the body says "average", so the statistic is ambiguous. No station or run splits published.',
  },
  {
    id: 'brandt-2025',
    name: 'Brandt et al. 2025, Frontiers in Physiology 16:1519240',
    kind: 'scientific',
    url: 'https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2025.1519240/full',
    retrieved: '2026-12-01',
    sampleSize: 'n = 11 recreational athletes (8 men, 3 women)',
    season: 'Simulated race, Open standards, treadmill runs',
    notes:
      'Medians from a lab-style simulation, not a competition. Tiny mixed-sex sample: useful as context, not as a division benchmark. Also reports VO2max correlates with finish time (rho = -0.71) while grip strength does not.',
  },
]

export const BUILTIN_ENTRIES: BenchmarkEntry[] = [
  ...(
    [
      ['menOpen', hms(1, 27, 56)],
      ['womenOpen', hms(1, 36, 20)],
      ['menPro', hms(1, 20, 54)],
      ['womenPro', hms(1, 26, 53)],
      ['doublesMen', hms(1, 16, 13)],
      ['doublesWomen', hms(1, 28, 13)],
      ['doublesMixed', hms(1, 23, 5)],
    ] as [DivisionId, number][]
  ).map(
    ([divisionId, valueSec]): BenchmarkEntry => ({
      sourceId: 'boxlife-pyrox-2026',
      divisionId,
      ageGroup: null,
      metric: 'total',
      valueSec,
      statistic: 'median-or-mean',
      percentile: 50,
      label: 'Typical finisher (Box Life / pyrox)',
    }),
  ),
  ...(
    [
      ['total', 86.5],
      ['runTotal', 51.2],
      ['stationTotal', 32.8],
      ['sledPush', 2.1],
      ['sledPull', 2.6],
      ['farmersCarry', 2.7],
      ['run5', 7.4],
      ['run6', 6.8],
      ['run8', 6.8],
    ] as [string, number][]
  ).map(
    ([metric, m]): BenchmarkEntry => ({
      sourceId: 'brandt-2025',
      divisionId: 'mixed-sample',
      ageGroup: null,
      metric,
      valueSec: min(m),
      statistic: 'median',
      percentile: 50,
      label: 'Brandt 2025 lab simulation median (n = 11)',
    }),
  ),
]

export const BUILTIN_DATASET: BenchmarkDataset = { sources: BUILTIN_SOURCES, entries: BUILTIN_ENTRIES }

export function mergeDatasets(...sets: BenchmarkDataset[]): BenchmarkDataset {
  const sources = new Map<string, BenchmarkSource>()
  const entries: BenchmarkEntry[] = []
  for (const s of sets) {
    for (const src of s.sources) sources.set(src.id, src)
    entries.push(...s.entries)
  }
  return { sources: [...sources.values()], entries }
}

/** Entries for a division, optionally age group, preferring official > third-party > scientific > estimated. */
export function benchmarksFor(ds: BenchmarkDataset, divisionId: DivisionId, ageGroup: string | null = null, sourceId?: string): BenchmarkEntry[] {
  const rank: Record<BenchmarkKind, number> = { official: 0, 'third-party': 1, scientific: 2, estimated: 3 }
  const kindOf = (id: string) => ds.sources.find((s) => s.id === id)?.kind ?? 'estimated'
  const matches = ds.entries.filter(
    (e) =>
      e.divisionId === divisionId &&
      (e.percentile == null || e.percentile === 50) &&
      (sourceId ? e.sourceId === sourceId : true) &&
      (ageGroup ? e.ageGroup === ageGroup || e.ageGroup == null : e.ageGroup == null),
  )
  const best = new Map<string, BenchmarkEntry>()
  for (const e of matches) {
    const cur = best.get(e.metric)
    const better =
      !cur ||
      (ageGroup && e.ageGroup === ageGroup && cur.ageGroup !== ageGroup) ||
      (rank[kindOf(e.sourceId)] < rank[kindOf(cur.sourceId)] && !(ageGroup && cur.ageGroup === ageGroup && e.ageGroup !== ageGroup))
    if (better) best.set(e.metric, e)
  }
  return [...best.values()]
}

/** Validate an imported dataset; throws with a readable message on bad input. */
export function validateDataset(raw: unknown): BenchmarkDataset {
  if (!raw || typeof raw !== 'object') throw new Error('Dataset must be a JSON object.')
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.sources) || !Array.isArray(obj.entries)) throw new Error('Dataset needs "sources" and "entries" arrays.')
  const kinds: BenchmarkKind[] = ['official', 'third-party', 'scientific', 'estimated']
  const sources = obj.sources.map((s, i) => {
    const src = { url: '', retrieved: '', sampleSize: '', season: '', notes: '', ...(s as object) } as BenchmarkSource
    if (!src.id || !src.name) throw new Error(`Source ${i} needs id and name.`)
    if (!kinds.includes(src.kind)) throw new Error(`Source ${src.id}: kind must be one of ${kinds.join(', ')}.`)
    return src
  })
  const ids = new Set(sources.map((s) => s.id))
  const entries = obj.entries.map((e, i) => {
    const en = { ageGroup: null, statistic: 'median', percentile: null, ...(e as object) } as BenchmarkEntry
    if (!en.label) en.label = en.metric
    if (!ids.has(en.sourceId)) throw new Error(`Entry ${i}: unknown sourceId "${en.sourceId}".`)
    if (typeof en.valueSec !== 'number' || !(en.valueSec > 0)) throw new Error(`Entry ${i}: valueSec must be a positive number.`)
    if (!en.metric) throw new Error(`Entry ${i}: metric is required.`)
    return en
  })
  return { sources, entries }
}
