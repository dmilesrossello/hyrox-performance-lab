import { describe, expect, it } from 'vitest'
import { EDGES, LANES, NODES } from './graph'
import { architectureMarkdown } from './mermaid'
import doc from '../../docs/ARCHITECTURE.md?raw'

// Keys only: nothing is loaded. Paths come back as '/src/...'.
const srcFiles = Object.keys(import.meta.glob(['/src/**/*.{ts,tsx,css}', '!/src/**/*.test.ts', '!/src/**/__tests__/**', '!/src/**/*.d.ts']))
const otherFiles = Object.keys(import.meta.glob(['/docs/*.md', '/scripts/*', '/*.md', '/.github/workflows/*.yml']))
const existing = new Set([...srcFiles, ...otherFiles].map((p) => p.replace(/^\//, '')))

describe('system map', () => {
  it('places every source file on a node', () => {
    expect(srcFiles.length).toBeGreaterThan(40)
    const mapped = new Set(NODES.flatMap((n) => n.files))
    const missing = srcFiles.map((p) => p.slice(1)).filter((f) => !mapped.has(f))
    expect(missing, 'Add these files to a node in src/architecture/graph.ts').toEqual([])
  })

  it('only lists files that exist', () => {
    const gone = NODES.flatMap((n) => n.files).filter((f) => !existing.has(f))
    expect(gone, 'Remove or rename these paths in src/architecture/graph.ts').toEqual([])
  })

  it('has unique ids, known lanes and valid edges', () => {
    const ids = NODES.map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
    const lanes = new Set(LANES.map((l) => l.id))
    expect(NODES.filter((n) => !lanes.has(n.lane))).toEqual([])
    const bad = EDGES.filter((e) => !ids.includes(e.from) || !ids.includes(e.to) || e.from === e.to)
    expect(bad).toEqual([])
  })

  it('gives every node at least one connection', () => {
    const linked = new Set(EDGES.flatMap((e) => [e.from, e.to]))
    expect(NODES.filter((n) => !linked.has(n.id)).map((n) => n.id)).toEqual([])
  })

  it('keeps docs/ARCHITECTURE.md in step (run `npm run diagram`)', () => {
    expect(doc).toBe(architectureMarkdown())
  })
})
