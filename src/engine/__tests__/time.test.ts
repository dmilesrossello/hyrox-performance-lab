import { describe, expect, it } from 'vitest'
import { formatDelta, formatDuration, formatPace, paceFromTime, parseDuration, timeFromPace } from '../time'

describe('time utilities', () => {
  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(3600 + 25 * 60 + 3)).toBe('1:25:03')
    expect(formatDuration(59.6)).toBe('1:00')
    expect(formatDuration(65, { forceHours: true })).toBe('0:01:05')
  })

  it('formats deltas with sign', () => {
    expect(formatDelta(-30)).toBe('-0:30')
    expect(formatDelta(75)).toBe('+1:15')
    expect(formatDelta(0.2)).toBe('±0:00')
  })

  it('parses durations and rejects invalid input', () => {
    expect(parseDuration('4:15')).toBe(255)
    expect(parseDuration('1:25:00')).toBe(5100)
    expect(parseDuration('90')).toBe(90)
    expect(parseDuration('3:50.5')).toBeCloseTo(230.5)
    expect(parseDuration('')).toBeNull()
    expect(parseDuration('4:75')).toBeNull()
    expect(parseDuration('abc')).toBeNull()
    expect(parseDuration('-1:00')).toBeNull()
  })

  it('converts between pace and time', () => {
    expect(paceFromTime(22 * 60, 5000)).toBe(264)
    expect(timeFromPace(264, 5000)).toBe(1320)
    expect(formatPace(264)).toBe('4:24/km')
    expect(() => paceFromTime(100, 0)).toThrow()
  })
})
