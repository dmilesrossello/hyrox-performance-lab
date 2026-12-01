/**
 * Erg file import. Reads CSV exports (Concept2 Logbook exports and generic CSVs) and turns
 * SkiErg / RowErg pieces into station tests. Column detection is header-keyword based so small
 * format differences between exports still work; the UI shows a preview before anything is saved.
 */
import { emptyTest, type TestRecord } from './records'
import type { StationId } from './standards'
import { parseDuration } from './time'

export function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  const t = text.replace(/^﻿/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === ',' || c === ';' || c === '\t') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((x) => x.trim() !== '')) rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim() !== '')) rows.push(row)
  return rows
}

export interface ErgPiece {
  date: string
  machine: StationId | null
  machineLabel: string
  distanceM: number
  timeSec: number
  avgHr: number | null
  description: string
}

function findCol(headers: string[], ...patterns: RegExp[]): number {
  const h = headers.map((x) => x.trim().toLowerCase())
  for (const p of patterns) {
    const i = h.findIndex((x) => p.test(x))
    if (i >= 0) return i
  }
  return -1
}

function toIsoDate(s: string): string | null {
  const str = s.trim()
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = str.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/) // dd/mm/yyyy (European) - ambiguous with US m/d/y
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    // if first part > 12 it must be the day; otherwise assume day/month (Europe)
    const [day, month] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b]
    return `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }
  const d = Date.parse(str)
  return Number.isNaN(d) ? null : new Date(d).toISOString().slice(0, 10)
}

function machineOf(s: string): { id: StationId | null; label: string } {
  const x = s.toLowerCase()
  if (/ski/.test(x)) return { id: 'skierg', label: 'SkiErg' }
  if (/row|rower|concept ?2 ?model|rowerg/.test(x)) return { id: 'row', label: 'RowErg' }
  if (/bike/.test(x)) return { id: null, label: 'BikeErg' }
  return { id: null, label: s.trim() || 'unknown' }
}

/** Parse erg pieces from a CSV export. `defaultMachine` is used when the file has no machine column. */
export function parseErgCSV(text: string, defaultMachine: StationId | null = null): { pieces: ErgPiece[]; warnings: string[] } {
  const rows = parseCSV(text)
  const warnings: string[] = []
  if (rows.length < 2) return { pieces: [], warnings: ['The file has no data rows.'] }
  const headers = rows[0]
  const cDate = findCol(headers, /^date$/, /date/, /start/)
  const cSec = findCol(headers, /work time \(seconds\)/, /time \(sec/, /seconds/, /^duration \(s/)
  const cFmt = findCol(headers, /work time \(formatted\)/, /^time$/, /time/, /duration/)
  const cDist = findCol(headers, /work distance/, /^distance/, /distance/, /meters|metres/)
  const cType = findCol(headers, /^type$/, /machine/, /erg/, /sport/, /activity/)
  const cHr = findCol(headers, /avg heart/, /average heart/, /heart rate/, /^hr/)
  const cDesc = findCol(headers, /description/, /workout/, /name/)
  if (cDate < 0 || (cSec < 0 && cFmt < 0) || cDist < 0) {
    return { pieces: [], warnings: [`Could not find date, time and distance columns. Headers found: ${headers.join(', ')}`] }
  }
  const pieces: ErgPiece[] = []
  rows.slice(1).forEach((r, idx) => {
    const date = toIsoDate(r[cDate] ?? '')
    const sec = cSec >= 0 && r[cSec] && Number.isFinite(Number(r[cSec])) ? Number(r[cSec]) : parseDuration((r[cFmt] ?? '').trim())
    const dist = Number(String(r[cDist] ?? '').replace(/[^\d.]/g, ''))
    if (!date || !sec || !(dist > 0)) {
      warnings.push(`Row ${idx + 2} skipped (missing date, time or distance).`)
      return
    }
    const m = cType >= 0 ? machineOf(r[cType] ?? '') : { id: defaultMachine, label: defaultMachine === 'skierg' ? 'SkiErg' : defaultMachine === 'row' ? 'RowErg' : 'unknown' }
    pieces.push({
      date,
      machine: m.id ?? (cType < 0 ? defaultMachine : null),
      machineLabel: m.label,
      distanceM: dist,
      timeSec: sec,
      avgHr: cHr >= 0 && Number(r[cHr]) > 0 ? Number(r[cHr]) : null,
      description: cDesc >= 0 ? (r[cDesc] ?? '').trim() : '',
    })
  })
  return { pieces, warnings }
}

/** Suggest which pieces are useful benchmarks: 500-2000 m single pieces on SkiErg/RowErg. */
export function isUsefulPiece(p: ErgPiece): boolean {
  return p.machine != null && p.distanceM >= 500 && p.distanceM <= 2000
}

export function pieceToTest(p: ErgPiece, source: string): TestRecord {
  const t = emptyTest('station', p.date)
  t.stationId = p.machine
  t.distanceM = p.distanceM
  t.resultSec = p.timeSec
  t.avgHr = p.avgHr
  t.notes = `Imported from ${source}${p.description ? `: ${p.description}` : ''}`
  return t
}

/** True when an equivalent test already exists (same date, station, distance and time). */
export function isDuplicate(p: ErgPiece, tests: TestRecord[]): boolean {
  return tests.some((t) => t.category === 'station' && t.date === p.date && t.stationId === p.machine && t.distanceM === p.distanceM && Math.abs(t.resultSec - p.timeSec) < 0.5)
}
