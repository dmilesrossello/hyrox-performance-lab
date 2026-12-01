/**
 * Venue profiles. The Roxzone (and run-lap layout) changes with every venue, so a venue profile
 * carries the Roxzone metres for each station. Nobody publishes official Roxzone distances; values
 * are either measured by the athlete (GPS / venue map / race video), shared by others, or a
 * generic estimate. Each profile says which.
 */
import { DEFAULT_ROXZONE } from './plan'
import type { RoxzoneInput } from './model'

export type VenueDataStatus = 'measured' | 'shared' | 'estimate' | 'not-published'

export interface Venue {
  id: string
  name: string
  city: string
  country: string
  season: string
  dates: string
  location: string
  /** Roxzone metres per station (8 values, in + out), or null when unknown. */
  roxzoneM: number[] | null
  status: VenueDataStatus
  notes: string
  sourceUrl: string
  builtIn?: boolean
}

/**
 * Generic per-station Roxzone distance. Kracey summarises Rox Lyfe's estimate of ~800 m of extra
 * Roxzone floor across a race ("roughly 700 to 800 metres", venue dependent) => ~95 m per station.
 * https://kracey.com/blog/hyrox-roxzone (retrieved 2026-12-01). An estimate, not a measurement.
 */
export const GENERIC_ROXZONE_M_PER_STATION = 95

const SPAIN_SRC = 'https://anabelavila.com/en/hyrox/valencia/'
const NOT_PUBLISHED = 'No official Roxzone distance is published. Enter metres from the venue map, your GPS watch or race video; until then the generic estimate is used.'

/** HYROX Spain 26/27 calendar as listed by anabelavila.com (third-party, retrieved 2026-12-01). */
export const SPAIN_VENUES: Venue[] = [
  { id: 'es-tenerife-2026', name: 'HYROX Tenerife', city: 'Tenerife', country: 'Spain', season: '26/27', dates: '4-6 Sep 2026', location: 'Not stated in source', roxzoneM: null, status: 'not-published', notes: `First edition in the Canary Islands. ${NOT_PUBLISHED}`, sourceUrl: SPAIN_SRC, builtIn: true },
  {
    id: 'es-valencia-2026', name: 'HYROX Valencia', city: 'Valencia', country: 'Spain', season: '26/27', dates: '15-18 Oct 2026', location: 'Feria Valencia',
    roxzoneM: null, status: 'not-published',
    notes: `2025 edition (Feria Valencia, Hall 1, level 3): run course was "almost three laps" per km with 11 sharp turns per km (anabelavila.com race review). ${NOT_PUBLISHED}`,
    sourceUrl: SPAIN_SRC, builtIn: true,
  },
  { id: 'es-barcelona-2026', name: 'HYROX Barcelona', city: 'Barcelona', country: 'Spain', season: '26/27', dates: '11-15 Nov 2026', location: 'Not stated in source', roxzoneM: null, status: 'not-published', notes: NOT_PUBLISHED, sourceUrl: SPAIN_SRC, builtIn: true },
  { id: 'es-bilbao-2027', name: 'HYROX Bilbao', city: 'Bilbao', country: 'Spain', season: '26/27', dates: '6-7 Feb 2027', location: 'Not stated in source', roxzoneM: null, status: 'not-published', notes: NOT_PUBLISHED, sourceUrl: SPAIN_SRC, builtIn: true },
  {
    id: 'es-madrid-2027', name: 'HYROX Madrid', city: 'Madrid', country: 'Spain', season: '26/27', dates: '17-21 Mar 2027', location: 'IFEMA Madrid',
    roxzoneM: null, status: 'not-published',
    notes: `2025 edition (IFEMA Hall 9): "a wide Roxzone" so each km was about two and a quarter laps; one competitor measured each lap at 477 m (anabelavila.com/hyrox/madrid). ${NOT_PUBLISHED}`,
    sourceUrl: 'https://anabelavila.com/en/hyrox/madrid', builtIn: true,
  },
  { id: 'es-malaga-2027', name: 'HYROX Málaga', city: 'Málaga', country: 'Spain', season: '26/27', dates: '15-18 Apr 2027', location: 'Not stated in source', roxzoneM: null, status: 'not-published', notes: NOT_PUBLISHED, sourceUrl: SPAIN_SRC, builtIn: true },
]

export function venueRoxzoneM(v: Venue): number[] {
  return v.roxzoneM && v.roxzoneM.length === 8 ? v.roxzoneM : Array(8).fill(GENERIC_ROXZONE_M_PER_STATION)
}

/** Apply a venue to a Roxzone input: switches to distance mode with the venue's metres. */
export function applyVenue(r: RoxzoneInput, v: Venue): RoxzoneInput {
  return { ...DEFAULT_ROXZONE, ...r, mode: 'distance', distancePerStationM: venueRoxzoneM(v), venueId: v.id }
}

export function validateVenues(raw: unknown): Venue[] {
  const arr = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { venues?: unknown }).venues) ? (raw as { venues: unknown[] }).venues : null
  if (!arr) throw new Error('Expected a JSON array of venues, or { "venues": [...] }.')
  return arr.map((x, i) => {
    const v = x as Partial<Venue>
    if (!v.id || !v.name) throw new Error(`Venue ${i + 1} needs an id and a name.`)
    let m: number[] | null = null
    if (v.roxzoneM != null) {
      if (typeof v.roxzoneM === 'number') m = Array(8).fill(v.roxzoneM)
      else if (Array.isArray(v.roxzoneM) && v.roxzoneM.length === 8 && v.roxzoneM.every((n) => typeof n === 'number' && n >= 0 && n < 1000)) m = v.roxzoneM
      else throw new Error(`Venue "${v.name}": roxzoneM must be one number or 8 numbers (metres per station).`)
    }
    return {
      id: String(v.id), name: String(v.name), city: v.city ?? '', country: v.country ?? '', season: v.season ?? '', dates: v.dates ?? '', location: v.location ?? '',
      roxzoneM: m, status: v.status ?? (m ? 'shared' : 'not-published'), notes: v.notes ?? '', sourceUrl: v.sourceUrl ?? '',
    }
  })
}

/**
 * Roxzone totals by finish bracket from HyroxDataLab's analysis of 825 results at one venue
 * (Utrecht), as reported by Kracey (https://kracey.com/blog/hyrox-roxzone, retrieved 2026-12-01).
 * Third-party, second-hand, single non-Spanish venue: context only.
 */
export const ROXZONE_REFERENCE = {
  source: 'HyroxDataLab via Kracey: 825 results, Utrecht',
  url: 'https://kracey.com/blog/hyrox-roxzone',
  brackets: [
    { label: 'sub-1:10', maxSec: 70 * 60, roxzoneSec: 3 * 60 + 41 },
    { label: '1:10-1:20', maxSec: 80 * 60, roxzoneSec: 4 * 60 + 33 },
    { label: '1:20-1:30', maxSec: 90 * 60, roxzoneSec: 5 * 60 + 19 },
    { label: '1:30+', maxSec: Infinity, roxzoneSec: 6 * 60 + 58 },
  ],
}

export function roxzoneReferenceFor(finishSec: number) {
  return ROXZONE_REFERENCE.brackets.find((b) => finishSec < b.maxSec)!
}
