// Writes docs/ARCHITECTURE.md from src/architecture/graph.ts. Run with `npm run diagram` (Node 22.18+).
import { writeFileSync } from 'node:fs'
import { architectureMarkdown } from '../src/architecture/mermaid.ts'

const path = new URL('../docs/ARCHITECTURE.md', import.meta.url)
writeFileSync(path, architectureMarkdown())
console.log('Wrote docs/ARCHITECTURE.md')
