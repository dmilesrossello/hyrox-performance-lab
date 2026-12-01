import { describe, expect, it } from 'vitest'
import { isDuplicate, isUsefulPiece, parseCSV, parseErgCSV, pieceToTest } from '../ergImport'
import { predict } from '../prediction'
import { createPlan } from '../plan'
import { emptyTest } from '../records'

const CONCEPT2 = `"Log ID","Date","Description","Work Time (Formatted)","Work Time (Seconds)","Rest Time (Formatted)","Work Distance","Avg Heart Rate","Type"
"1","2026-11-02 18:01:00","1000m row","3:52.4","232.4","","1000","171","RowErg"
"2","2026-11-05 07:30:00","1000m ski","4:12.0","252.0","","1000","168","SkiErg"
"3","2026-11-06 07:30:00","bike","20:00.0","1200.0","","9000","140","BikeErg"
"4","2026-11-07 07:30:00","500m sprint","1:38.0","98.0","","500","","RowErg"`

describe('erg import', () => {
  it('parses quoted CSV', () => {
    expect(parseCSV('a,b\n"x, y","he said ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"']])
  })

  it('reads a Concept2-style export', () => {
    const { pieces } = parseErgCSV(CONCEPT2)
    expect(pieces).toHaveLength(4)
    expect(pieces[0]).toMatchObject({ date: '2026-11-02', machine: 'row', distanceM: 1000, timeSec: 232.4, avgHr: 171 })
    expect(pieces[1].machine).toBe('skierg')
    expect(pieces[2].machine).toBeNull()
    expect(pieces.filter(isUsefulPiece)).toHaveLength(3)
  })

  it('reads a generic CSV with formatted times and a default machine', () => {
    const { pieces, warnings } = parseErgCSV('date,time,distance\n05/11/2026,4:15,1000\nbad,,\n', 'skierg')
    expect(pieces).toHaveLength(1)
    expect(pieces[0]).toMatchObject({ date: '2026-11-05', machine: 'skierg', timeSec: 255 })
    expect(warnings).toHaveLength(1)
  })

  it('reports missing columns', () => {
    expect(parseErgCSV('foo,bar\n1,2').warnings[0]).toMatch(/Could not find/)
  })

  it('imported pieces feed the prediction engine', () => {
    const { pieces } = parseErgCSV(CONCEPT2)
    const tests = pieces.filter(isUsefulPiece).map((p) => pieceToTest(p, 'test.csv'))
    expect(isDuplicate(pieces[0], tests)).toBe(true)
    const pred = predict(createPlan('menOpen'), tests, [], { useCalibration: true, monteCarloRuns: 50, seed: 1, asOf: '2026-12-01' })
    // latest RowErg piece is the 500 m sprint, scaled up to 1000 m
    expect(pred.stations.row.source).toBe('test')
    expect(pred.stations.row.baseSec).toBeGreaterThan(196)
    expect(pred.stations.skierg.baseSec).toBe(252)
  })
})

describe('multi-stage benchmark workout', () => {
  it('infers untested station bases and personal run fatigue', () => {
    const base = predict(createPlan('menOpen'), [{ ...emptyTest('run_tt', '2026-11-20'), distanceM: 5000, resultSec: 1320 }], [], { useCalibration: true, monteCarloRuns: 50, seed: 1, asOf: '2026-12-01' })
    const pace = base.running.freshPaceSec
    const r = base.realistic
    // athlete whose runs after stations are 25% slower than fresh, much more than the model expects
    const splits: number[] = []
    for (let i = 0; i < 5; i++) {
      splits.push(i === 0 ? r.runs[0].timeSec : pace * 1.25)
      splits.push(r.stations[i].timeSec * 1.1)
    }
    const sim = { ...emptyTest('stage_sim', '2026-11-25'), splitsSec: splits, reps: 5, resultSec: splits.reduce((a, b) => a + b) }
    const p = predict(createPlan('menOpen'), [{ ...emptyTest('run_tt', '2026-11-20'), distanceM: 5000, resultSec: 1320 }, sim], [], { useCalibration: true, monteCarloRuns: 50, seed: 1, asOf: '2026-12-01' })
    expect(p.simulation?.stages).toBe(5)
    expect(p.stations.sledPush.source).toBe('simulation')
    expect(p.stations.row.source).toBe('simulation')
    expect(p.stations.farmersCarry.source).toBe('manual')
    expect(p.simulation!.runs.every((x) => x.factor > 1)).toBe(true)
    expect(p.realistic.runs[3].timeSec).toBeGreaterThan(r.runs[3].timeSec)
    // runs after the benchmark's last stage also slow (damped)
    expect(p.realistic.runs[7].timeSec).toBeGreaterThan(r.runs[7].timeSec)
  })
})

import { SPAIN_VENUES, applyVenue, validateVenues, roxzoneReferenceFor, GENERIC_ROXZONE_M_PER_STATION } from '../venues'
import { DEFAULT_ROXZONE } from '../plan'

describe('venues', () => {
  it('ships the Spanish 26/27 events without invented distances', () => {
    expect(SPAIN_VENUES.map((v) => v.city)).toEqual(['Tenerife', 'Valencia', 'Barcelona', 'Bilbao', 'Madrid', 'Málaga'])
    expect(SPAIN_VENUES.every((v) => v.roxzoneM === null && v.status === 'not-published')).toBe(true)
  })

  it('applies a venue as distance-mode roxzone, using the generic estimate when unmeasured', () => {
    const r = applyVenue(DEFAULT_ROXZONE, SPAIN_VENUES[4])
    expect(r.mode).toBe('distance')
    expect(r.venueId).toBe('es-madrid-2027')
    expect(r.distancePerStationM).toEqual(Array(8).fill(GENERIC_ROXZONE_M_PER_STATION))
  })

  it('validates imported venues', () => {
    const v = validateVenues({ venues: [{ id: 'x', name: 'X', roxzoneM: 80 }, { id: 'y', name: 'Y', roxzoneM: [1, 2, 3, 4, 5, 6, 7, 8] }] })
    expect(v[0].roxzoneM).toEqual(Array(8).fill(80))
    expect(v[0].status).toBe('shared')
    expect(() => validateVenues([{ id: 'z', name: 'Z', roxzoneM: [1, 2] }])).toThrow(/8 numbers/)
    expect(() => validateVenues({})).toThrow()
  })

  it('finds the roxzone reference bracket', () => {
    expect(roxzoneReferenceFor(85 * 60).label).toBe('1:20-1:30')
    expect(roxzoneReferenceFor(100 * 60).label).toBe('1:30+')
  })
})
