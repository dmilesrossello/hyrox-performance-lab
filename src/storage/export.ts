/** JSON / CSV export and import. */
import { STATION_IDS, STATION_META, type StationId } from '../engine/standards'
import type { RaceResult } from '../engine/race'
import { formatDuration } from '../engine/time'
import type { PredictionSnapshot, RaceRecord, TestRecord } from '../engine/records'
import { migrate, type AppData } from './schema'

export function toJSON(data: AppData): string {
  return JSON.stringify({ app: 'hyrox-performance-lab', exportedAt: new Date().toISOString(), ...data }, null, 2)
}

export function fromJSON(text: string): AppData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('File is not valid JSON.')
  }
  if (!raw || typeof raw !== 'object' || !('profile' in raw) || !('activePlan' in raw)) {
    throw new Error('This does not look like a HYROX Performance Lab export.')
  }
  return migrate(raw)
}

function csvCell(v: unknown): string {
  if (v == null) return ''
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCSV(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
}

export function testsToCSV(tests: TestRecord[]): string {
  return toCSV(
    ['date', 'category', 'station', 'after_station', 'custom_name', 'distance_m', 'reps', 'result_sec', 'result', 'splits_sec', 'load_kg', 'rest_sec', 'condition', 'avg_hr', 'max_hr', 'notes'],
    tests.map((t) => [
      t.date, t.category, t.stationId, t.afterStationId, t.customName, t.distanceM, t.reps, t.resultSec.toFixed(1), formatDuration(t.resultSec),
      t.splitsSec.join(' '), t.loadKg, t.restSec, t.condition, t.avgHr, t.maxHr, t.notes,
    ]),
  )
}

export function racesToCSV(races: RaceRecord[]): string {
  return toCSV(
    ['date', 'kind', 'name', 'division', 'total_sec', 'total', ...Array.from({ length: 8 }, (_, i) => `run${i + 1}_sec`), ...STATION_IDS.map((id) => `${id}_sec`), 'roxzone_sec', 'notes'],
    races.map((r) => [
      r.date, r.kind, r.name, r.divisionId, r.totalSec.toFixed(1), formatDuration(r.totalSec),
      ...Array.from({ length: 8 }, (_, i) => r.runSplitsSec[i] ?? ''),
      ...STATION_IDS.map((id) => r.stationSplitsSec[id] ?? ''),
      r.roxzoneSec, r.notes,
    ]),
  )
}

export function predictionsToCSV(p: PredictionSnapshot[]): string {
  return toCSV(
    ['date', 'label', 'division', 'realistic_sec', 'optimistic_sec', 'conservative_sec', 'run_sec', 'station_sec', 'roxzone_sec', 'realistic'],
    p.map((x) => [x.date, x.label, x.divisionId, x.realisticSec.toFixed(0), x.optimisticSec.toFixed(0), x.conservativeSec.toFixed(0), x.runSec.toFixed(0), x.stationSec.toFixed(0), x.roxzoneSec.toFixed(0), formatDuration(x.realisticSec)]),
  )
}

export function raceResultToCSV(r: RaceResult): string {
  const rows: unknown[][] = r.segments.map((s) => [
    s.name, s.kind, s.baseSec.toFixed(1), s.fatiguePct.toFixed(1), s.restSec.toFixed(1), s.timeSec.toFixed(1), formatDuration(s.timeSec), s.paceSecPerKm ? formatDuration(s.paceSecPerKm) : '', formatDuration(s.clockSec),
  ])
  rows.push(['Roxzone', 'roxzone', '', '', '', r.totals.roxzoneSec.toFixed(1), formatDuration(r.totals.roxzoneSec), '', ''])
  rows.push(['TOTAL', '', '', '', '', r.totals.totalSec.toFixed(1), formatDuration(r.totals.totalSec), formatDuration(r.totals.avgRunPaceSec), ''])
  return toCSV(['segment', 'kind', 'base_sec', 'fatigue_pct', 'rest_sec', 'time_sec', 'time', 'pace', 'race_clock'], rows)
}

export function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const stationName = (id: StationId) => STATION_META[id].name
