import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL } from '../engine/model'
import { CHANGELOG, PARAM_DOCS } from './register'

describe('white paper register', () => {
  it('documents exactly the model settings that exist', () => {
    expect(Object.keys(PARAM_DOCS).sort()).toEqual(Object.keys(DEFAULT_MODEL).sort())
  })
  it('has a dated change log, newest first', () => {
    const dates = CHANGELOG.map((c) => c.date)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(CHANGELOG[0].changes.length).toBeGreaterThan(0)
  })
})
