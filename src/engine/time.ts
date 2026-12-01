/** Time and pace helpers. All engine times are in seconds (floating point). */

export function formatDuration(totalSec: number, opts: { forceHours?: boolean; decimals?: boolean } = {}): string {
  if (!Number.isFinite(totalSec)) return '--:--'
  const sign = totalSec < 0 ? '-' : ''
  let s = Math.abs(totalSec)
  s = opts.decimals ? Math.round(s * 10) / 10 : Math.round(s)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const secRaw = s % 60
  const sec = opts.decimals ? secRaw.toFixed(1).padStart(4, '0') : String(Math.floor(secRaw)).padStart(2, '0')
  if (h > 0 || opts.forceHours) return `${sign}${h}:${String(m).padStart(2, '0')}:${sec}`
  return `${sign}${m}:${sec}`
}

/** Signed delta, e.g. "+0:12" / "-1:05". Zero renders as "±0:00". */
export function formatDelta(deltaSec: number): string {
  if (Math.round(deltaSec) === 0) return '±0:00'
  return (deltaSec > 0 ? '+' : '-') + formatDuration(Math.abs(deltaSec))
}

export function formatPace(secPerKm: number): string {
  return `${formatDuration(secPerKm)}/km`
}

/**
 * Parse "ss", "m:ss", "mm:ss.s" or "h:mm:ss" into seconds.
 * Returns null for anything that is not a valid non-negative duration.
 */
export function parseDuration(input: string): number | null {
  const str = input.trim()
  if (str === '') return null
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(str)) return null
  const parts = str.split(':')
  const nums = parts.map(Number)
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null
  // every part after the first must be < 60
  for (let i = 1; i < nums.length; i++) if (nums[i] >= 60) return null
  return nums.reduce((acc, n) => acc * 60 + n, 0)
}

export function paceFromTime(timeSec: number, distanceM: number): number {
  if (distanceM <= 0) throw new Error('distance must be positive')
  return timeSec / (distanceM / 1000)
}

export function timeFromPace(paceSecPerKm: number, distanceM: number): number {
  return paceSecPerKm * (distanceM / 1000)
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x))
}

export function round1(x: number): number {
  return Math.round(x * 10) / 10
}
