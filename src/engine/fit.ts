/**
 * Minimal FIT (Flexible and Interoperable Data Transfer) decoder for activity files from
 * Garmin, COROS, Polar, Suunto, Wahoo and other watches. Reads only what fatigue analysis needs:
 * session, lap and record (1 Hz samples) messages. Runs entirely in the browser.
 *
 * Protocol: https://developer.garmin.com/fit/protocol/ (public spec).
 */

export interface FitRecord {
  /** Seconds since the activity start. */
  t: number
  hr: number | null
  /** m/s */
  speed: number | null
  /** cumulative metres */
  distance: number | null
  power: number | null
  cadence: number | null
}

export interface FitLap {
  index: number
  /** Seconds since the activity start. */
  startSec: number
  elapsedSec: number
  timerSec: number
  distanceM: number | null
  avgSpeed: number | null
  avgHr: number | null
  maxHr: number | null
  sport: string | null
}

export interface FitActivity {
  startTime: Date | null
  sport: string | null
  subSport: string | null
  totalElapsedSec: number | null
  totalDistanceM: number | null
  avgHr: number | null
  maxHr: number | null
  laps: FitLap[]
  records: FitRecord[]
}

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0)

const SPORTS: Record<number, string> = {
  0: 'generic', 1: 'running', 2: 'cycling', 4: 'fitness equipment', 5: 'swimming', 10: 'training', 11: 'walking',
  15: 'rowing', 17: 'hiking', 62: 'hiit',
}

interface FieldDef { num: number; size: number; baseType: number }
interface MsgDef { global: number; little: boolean; fields: FieldDef[]; devBytes: number }

/** Read one value of a base type; returns null for the FIT "invalid" sentinel. */
function readValue(v: DataView, off: number, size: number, baseType: number, little: boolean): number | null {
  const t = baseType & 0x1f
  switch (t) {
    case 0: case 2: case 10: case 13: { // enum, uint8, uint8z, byte
      if (size < 1) return null
      const x = v.getUint8(off)
      return x === 0xff || (t === 10 && x === 0) ? null : x
    }
    case 1: { const x = v.getInt8(off); return x === 0x7f ? null : x }
    case 3: { if (size < 2) return null; const x = v.getInt16(off, little); return x === 0x7fff ? null : x }
    case 4: case 11: { if (size < 2) return null; const x = v.getUint16(off, little); return x === 0xffff || (t === 11 && x === 0) ? null : x }
    case 5: { if (size < 4) return null; const x = v.getInt32(off, little); return x === 0x7fffffff ? null : x }
    case 6: case 12: { if (size < 4) return null; const x = v.getUint32(off, little); return x === 0xffffffff || (t === 12 && x === 0) ? null : x }
    case 8: { if (size < 4) return null; const x = v.getFloat32(off, little); return Number.isFinite(x) ? x : null }
    case 9: { if (size < 8) return null; const x = v.getFloat64(off, little); return Number.isFinite(x) ? x : null }
    default: return null // strings, 64-bit ints: not needed
  }
}

export function parseFit(buffer: ArrayBuffer): FitActivity {
  const v = new DataView(buffer)
  if (buffer.byteLength < 14) throw new Error('This file is too small to be a FIT file.')
  const headerSize = v.getUint8(0)
  const sig = String.fromCharCode(v.getUint8(8), v.getUint8(9), v.getUint8(10), v.getUint8(11))
  if (sig !== '.FIT' || (headerSize !== 12 && headerSize !== 14)) throw new Error('Not a FIT file (missing ".FIT" header).')
  const dataSize = v.getUint32(4, true)
  const end = Math.min(buffer.byteLength, headerSize + dataSize)

  const defs = new Map<number, MsgDef>()
  let off = headerSize
  let lastTs = 0
  const sessions: Record<number, number | null>[] = []
  const laps: Record<number, number | null>[] = []
  const records: Record<number, number | null>[] = []

  while (off < end) {
    const h = v.getUint8(off++)
    if (h & 0x80) {
      // compressed timestamp data message
      const local = (h >> 5) & 0x3
      const tOff = h & 0x1f
      const def = defs.get(local)
      if (!def) throw new Error('Corrupt FIT file (data before definition).')
      let ts = (lastTs & ~0x1f) + tOff
      if (tOff < (lastTs & 0x1f)) ts += 0x20
      lastTs = ts
      const vals = readFields(v, off, def)
      vals[253] = ts
      off += def.fields.reduce((a, f) => a + f.size, 0) + def.devBytes
      collect(def.global, vals)
      continue
    }
    const local = h & 0x0f
    if (h & 0x40) {
      // definition message
      const little = v.getUint8(off + 1) === 0
      const global = v.getUint16(off + 2, little)
      const n = v.getUint8(off + 4)
      off += 5
      const fields: FieldDef[] = []
      for (let i = 0; i < n; i++) {
        fields.push({ num: v.getUint8(off), size: v.getUint8(off + 1), baseType: v.getUint8(off + 2) })
        off += 3
      }
      let devBytes = 0
      if (h & 0x20) {
        const nd = v.getUint8(off++)
        for (let i = 0; i < nd; i++) {
          devBytes += v.getUint8(off + 1)
          off += 3
        }
      }
      defs.set(local, { global, little, fields, devBytes })
    } else {
      const def = defs.get(local)
      if (!def) throw new Error('Corrupt FIT file (data before definition).')
      const vals = readFields(v, off, def)
      off += def.fields.reduce((a, f) => a + f.size, 0) + def.devBytes
      if (vals[253] != null) lastTs = vals[253]!
      collect(def.global, vals)
    }
  }

  function collect(global: number, vals: Record<number, number | null>) {
    if (global === 18) sessions.push(vals)
    else if (global === 19) laps.push(vals)
    else if (global === 20) records.push(vals)
  }

  const s = sessions[0] ?? {}
  const firstTs = s[2] ?? laps[0]?.[2] ?? records[0]?.[253] ?? null
  const rel = (ts: number | null | undefined) => (ts != null && firstTs != null ? ts - firstTs : 0)
  const sportName = (x: number | null | undefined) => (x == null ? null : SPORTS[x] ?? `sport ${x}`)

  return {
    startTime: firstTs != null ? new Date(FIT_EPOCH_MS + firstTs * 1000) : null,
    sport: sportName(s[5]),
    subSport: s[6] != null ? String(s[6]) : null,
    totalElapsedSec: s[7] != null ? s[7] / 1000 : null,
    totalDistanceM: s[9] != null ? s[9] / 100 : null,
    avgHr: s[16] ?? null,
    maxHr: s[17] ?? null,
    laps: laps.map((l, i) => {
      const speed = l[110] != null ? l[110] / 1000 : l[13] != null ? l[13] / 1000 : null
      return {
        index: i,
        startSec: rel(l[2]),
        elapsedSec: (l[7] ?? 0) / 1000,
        timerSec: (l[8] ?? l[7] ?? 0) / 1000,
        distanceM: l[9] != null ? l[9] / 100 : null,
        avgSpeed: speed,
        avgHr: l[15] ?? null,
        maxHr: l[16] ?? null,
        sport: sportName(l[25]),
      }
    }),
    records: records.map((r) => ({
      t: rel(r[253]),
      hr: r[3] ?? null,
      speed: r[73] != null ? r[73] / 1000 : r[6] != null ? r[6] / 1000 : null,
      distance: r[5] != null ? r[5] / 100 : null,
      power: r[7] ?? null,
      cadence: r[4] ?? null,
    })),
  }
}

function readFields(v: DataView, off: number, def: MsgDef): Record<number, number | null> {
  const out: Record<number, number | null> = {}
  let o = off
  for (const f of def.fields) {
    out[f.num] = o + f.size <= v.byteLength ? readValue(v, o, f.size, f.baseType, def.little) : null
    o += f.size
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Minimal encoder, used by tests (and handy for generating sample files). Little-endian only.
// ---------------------------------------------------------------------------------------------

export interface EncodeField { num: number; type: 'u8' | 'u16' | 'u32'; value: number | null }
export interface EncodeMessage { global: number; fields: EncodeField[] }

const TYPE_INFO = { u8: { size: 1, base: 0x02, invalid: 0xff }, u16: { size: 2, base: 0x84, invalid: 0xffff }, u32: { size: 4, base: 0x86, invalid: 0xffffffff } }

export function encodeFit(messages: EncodeMessage[]): ArrayBuffer {
  const bytes: number[] = []
  const push = (n: number, size: number) => {
    for (let i = 0; i < size; i++) bytes.push((n >>> (8 * i)) & 0xff)
  }
  let lastKey = ''
  for (const m of messages) {
    const key = `${m.global}:${m.fields.map((f) => `${f.num}${f.type}`).join(',')}`
    if (key !== lastKey) {
      bytes.push(0x40, 0, 0)
      push(m.global, 2)
      bytes.push(m.fields.length)
      for (const f of m.fields) bytes.push(f.num, TYPE_INFO[f.type].size, TYPE_INFO[f.type].base)
      lastKey = key
    }
    bytes.push(0x00)
    for (const f of m.fields) push(f.value == null ? TYPE_INFO[f.type].invalid : Math.round(f.value), TYPE_INFO[f.type].size)
  }
  const out = new Uint8Array(14 + bytes.length + 2)
  const dv = new DataView(out.buffer)
  out[0] = 14
  out[1] = 0x20
  dv.setUint16(2, 2132, true)
  dv.setUint32(4, bytes.length, true)
  out.set([0x2e, 0x46, 0x49, 0x54], 8)
  out.set(bytes, 14)
  return out.buffer
}
