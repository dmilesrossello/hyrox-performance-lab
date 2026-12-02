/** Mermaid export of the system map, written to docs/ARCHITECTURE.md by `npm run diagram`. */
import { EDGES, KIND_LABEL, LANES, NODES, type NodeKind } from './graph.ts'

const KIND_STYLE: Record<NodeKind, string> = {
  source: 'fill:#13202a,stroke:#4aa3c7,color:#e8eaed',
  transform: 'fill:#1d1a2b,stroke:#9a86e8,color:#e8eaed',
  dataset: 'fill:#132420,stroke:#3db39a,color:#e8eaed',
  reference: 'fill:#1a2216,stroke:#8fbf5a,color:#e8eaed',
  model: 'fill:#13192b,stroke:#5b8def,color:#e8eaed',
  logic: 'fill:#251a14,stroke:#e58a4e,color:#e8eaed',
  state: 'fill:#1b1f24,stroke:#9aa1ab,color:#e8eaed',
  page: 'fill:#14171b,stroke:#646b75,color:#e8eaed',
  doc: 'fill:#26210f,stroke:#e3b04b,color:#e8eaed',
  pipeline: 'fill:#261519,stroke:#ef6b6b,color:#e8eaed',
}

const id = (s: string) => s.replace(/[^a-zA-Z0-9]/g, '_')
const text = (s: string) => s.replace(/"/g, "'")

export function toMermaid(): string {
  const out: string[] = ['flowchart LR']
  for (const lane of LANES) {
    out.push(`  subgraph ${lane.id}["${lane.label}"]`, '    direction TB')
    for (const n of NODES.filter((x) => x.lane === lane.id).sort((a, b) => a.row - b.row)) {
      const shape = n.kind === 'dataset' || n.kind === 'reference' ? [`[("`, `")]`] : n.kind === 'source' ? [`>"`, `"]`] : [`["`, `"]`]
      const planned = n.status === 'planned' ? ' (planned)' : ''
      out.push(`    ${id(n.id)}${shape[0]}${text(n.label)}${planned}${shape[1]}`)
    }
    out.push('  end')
  }
  for (const e of EDGES) {
    const arrow = e.kind === 'planned' || e.kind === 'control' ? (e.both ? '<-.->' : '-.->') : e.both ? '<-->' : '-->'
    out.push(`  ${id(e.from)} ${arrow}|"${text(e.label)}"| ${id(e.to)}`)
  }
  for (const k of Object.keys(KIND_STYLE) as NodeKind[]) {
    const members = NODES.filter((n) => n.kind === k).map((n) => id(n.id))
    if (!members.length) continue
    out.push(`  classDef ${k} ${KIND_STYLE[k]}`, `  class ${members.join(',')} ${k}`)
  }
  const planned = NODES.filter((n) => n.status === 'planned').map((n) => id(n.id))
  if (planned.length) out.push('  classDef planned stroke-dasharray:5 4', `  class ${planned.join(',')} planned`)
  return out.join('\n')
}

export function architectureMarkdown(): string {
  const table = NODES.map((n) => {
    const lane = LANES.find((l) => l.id === n.lane)!.label
    const files = n.files.length ? n.files.map((f) => `\`${f}\``).join(', ') : '(outside the repo)'
    const status = n.status === 'planned' ? ' **(planned)**' : ''
    return `| ${n.label}${status} | ${lane} | ${KIND_LABEL[n.kind]} | ${n.summary} | ${files} |`
  })
  return [
    '# System map',
    '',
    '<!-- Generated from src/architecture/graph.ts by `npm run diagram`. Do not edit by hand. -->',
    '',
    'How HYROX Performance Lab fits together, from what goes in (left) to what you see and how it ships (right).',
    'The same map is interactive in the app under **Insights → System map**: click any box to see its files and connections.',
    '',
    '**To change it:** edit `src/architecture/graph.ts` (nodes, edges, lanes), run `npm run diagram`, and commit both files.',
    'Tests fail if a source file is on no node, a listed file no longer exists, or this page is out of date.',
    '',
    'Solid arrows carry data. Dotted arrows are rules, checks or settings, or things that are planned but not built.',
    '',
    '```mermaid',
    toMermaid(),
    '```',
    '',
    '## Components',
    '',
    '| Component | Lane | Type | What it does | Files |',
    '| --- | --- | --- | --- | --- |',
    ...table,
    '',
  ].join('\n')
}
