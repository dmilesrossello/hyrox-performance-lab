import { describe, expect, it } from 'vitest'
import { MemoryRepository } from './repository'
import { defaultData, defaultWorkspace, migrate, migrateWorkspace } from './schema'
import { fromJSON, toCSV, toJSON, testsToCSV } from './export'

describe('storage', () => {
  it('round-trips through a repository', () => {
    const repo = new MemoryRepository()
    const w = defaultWorkspace()
    const d = w.athletes[1].data
    d.profile.name = 'Test Athlete'
    d.activePlan.controls.globalFatigue = 1.4
    repo.save(w)
    const back = repo.load().athletes[1].data
    expect(back.profile.name).toBe('Test Athlete')
    expect(back.activePlan.controls.globalFatigue).toBe(1.4)
  })

  it('starts with Danny, Diego and the D-Molition team', () => {
    const w = defaultWorkspace()
    expect(w.athletes.map((a) => a.data.profile.name)).toEqual(['Danny', 'Diego'])
    expect(w.team.name).toBe('D-Molition')
    expect(w.team.memberIds).toEqual(['danny', 'diego'])
    expect(w.team.divisionId).toBe('doublesMen')
  })

  it('keeps single-athlete (v1) data as the first athlete', () => {
    const v1 = defaultData()
    v1.tests = v1.tests.slice(0, 2)
    v1.profile.name = ''
    const w = migrateWorkspace(JSON.parse(JSON.stringify(v1)))
    expect(w.athletes).toHaveLength(2)
    expect(w.athletes[0].data.tests).toHaveLength(2)
    expect(w.athletes[0].data.profile.name).toBe('Danny')
    expect(w.athletes[1].data.profile.name).toBe('Diego')
  })

  it('migrates partial or broken data safely', () => {
    expect(migrate(null).version).toBe(1)
    const m = migrate({ profile: { name: 'x' }, tests: 'nope', activePlan: { foo: 1 } })
    expect(m.profile.name).toBe('x')
    expect(Array.isArray(m.tests)).toBe(true)
    expect(m.activePlan.runs).toHaveLength(8)
  })

  it('fills in plan fields added later', () => {
    const d = defaultData()
    const old = JSON.parse(JSON.stringify(d))
    delete old.activePlan.controls.customPacingPct
    expect(migrate(old).activePlan.controls.customPacingPct).toHaveLength(8)
  })

  it('exports and re-imports JSON', () => {
    const d = defaultData()
    d.profile.name = 'Round Trip'
    expect(fromJSON(toJSON(d)).profile.name).toBe('Round Trip')
    expect(() => fromJSON('{bad')).toThrow(/valid JSON/)
    expect(() => fromJSON('{"a":1}')).toThrow(/does not look like/)
  })

  it('escapes CSV cells', () => {
    expect(toCSV(['a', 'b'], [['x,y', 'he said "hi"']])).toBe('a,b\n"x,y","he said ""hi"""')
    const csv = testsToCSV(defaultData().tests)
    expect(csv.split('\n')).toHaveLength(6)
  })
})
