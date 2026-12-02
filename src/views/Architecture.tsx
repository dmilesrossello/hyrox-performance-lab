import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EDGES, KIND_LABEL, LANES, NODES, REPO_URL, type ArchEdge, type ArchNode, type NodeKind } from '../architecture/graph'

/* Layout (SVG units). Positions come from each node's lane and row in graph.ts. */
const NODE_W = 184
const NODE_H = 50
const LANE_W = 220
const ROW_H = 68
const TOP = 64
const PAD_X = 18
const ROWS = Math.max(...NODES.map((n) => n.row)) + 1
const WIDTH = LANES.length * LANE_W + 56 // room for same-lane loops on the right
const HEIGHT = TOP + ROWS * ROW_H + 16

const KIND_COLOR: Record<NodeKind, string> = {
  source: '#4aa3c7',
  transform: '#9a86e8',
  dataset: '#3db39a',
  reference: '#8fbf5a',
  model: '#5b8def',
  logic: '#e58a4e',
  state: '#9aa1ab',
  page: '#7d8590',
  doc: '#e3b04b',
  pipeline: '#ef6b6b',
}

const KIND_ICON: Record<NodeKind, string> = {
  source: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  transform: 'M4 7h11l-3-3M20 17H9l3 3M15 7l5 0M4 17h5',
  dataset: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  reference: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  model: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  logic: 'M6 3v6a6 6 0 0 0 6 6h6M18 15l-3-3M18 15l-3 3M6 21v-6',
  state: 'M12 3 3 8l9 5 9-5zM3 13l9 5 9-5',
  page: 'M3 5h18v14H3zM3 9h18M7 7h.01',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  pipeline: 'M5 19 19 5M19 5h-6M19 5v6M5 13v6h6',
}

const byId = new Map(NODES.map((n) => [n.id, n]))
const laneIndex = new Map(LANES.map((l, i) => [l.id, i]))
const pos = (n: ArchNode) => ({ x: (laneIndex.get(n.lane) ?? 0) * LANE_W + PAD_X, y: TOP + n.row * ROW_H })

interface Path { d: string; mx: number; my: number }

function edgePath(e: ArchEdge): Path {
  const a = byId.get(e.from)!
  const b = byId.get(e.to)!
  const pa = pos(a)
  const pb = pos(b)
  const ay = pa.y + NODE_H / 2
  const by = pb.y + NODE_H / 2
  const la = laneIndex.get(a.lane)!
  const lb = laneIndex.get(b.lane)!
  if (la === lb) {
    // same lane: loop out to the right
    const x = pa.x + NODE_W
    const bulge = 36 + Math.min(40, Math.abs(by - ay) / 6)
    return { d: `M${x},${ay} C${x + bulge},${ay} ${x + bulge},${by} ${x},${by}`, mx: x + bulge * 0.75, my: (ay + by) / 2 }
  }
  if (lb > la) {
    const x1 = pa.x + NODE_W
    const x2 = pb.x
    const dx = Math.max(40, (x2 - x1) * 0.45)
    return { d: `M${x1},${ay} C${x1 + dx},${ay} ${x2 - dx},${by} ${x2},${by}`, mx: (x1 + x2) / 2, my: (ay + by) / 2 }
  }
  // backwards: leave from the left, arrive on the right
  const x1 = pa.x
  const x2 = pb.x + NODE_W
  const dx = 60
  return { d: `M${x1},${ay} C${x1 - dx},${ay} ${x2 + dx},${by} ${x2},${by}`, mx: (x1 + x2) / 2, my: (ay + by) / 2 }
}

const PATHS = new Map(EDGES.map((e) => [e, edgePath(e)]))

interface Lineage { nodes: Set<string>; edges: Set<ArchEdge> }

/**
 * Direct mode: every edge touching `id`, in either direction.
 * Deep mode: everything upstream and downstream, following edges in their drawn direction only
 * (read-write edges are not walked backwards, otherwise everything would light up), and ignoring
 * background wiring on the way up.
 */
function lineage(id: string, deep: boolean): Lineage {
  const nodes = new Set([id])
  const edges = new Set<ArchEdge>()
  if (!deep) {
    for (const e of EDGES) {
      if (e.from === id || e.to === id) {
        edges.add(e)
        nodes.add(e.from)
        nodes.add(e.to)
      }
    }
    return { nodes, edges }
  }
  for (const dir of ['up', 'down'] as const) {
    const queue = [id]
    const seen = new Set([id])
    while (queue.length) {
      const cur = queue.shift()!
      for (const e of EDGES) {
        if (dir === 'up' && e.minor) continue
        const next = dir === 'down' ? (e.from === cur ? e.to : null) : e.to === cur ? e.from : null
        if (!next) continue
        edges.add(e)
        nodes.add(next)
        if (!seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
  }
  return { nodes, edges }
}

function Icon({ kind, size = 16 }: { kind: NodeKind; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={KIND_COLOR[kind]} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={KIND_ICON[kind]} />
    </svg>
  )
}

export function Architecture() {
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [deep, setDeep] = useState(false)
  const [labels, setLabels] = useState(false)
  const [zoom, setZoom] = useState<number | null>(null)
  const [fit, setFit] = useState(0.5)
  const [full, setFull] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; sl: number; st: number; moved: boolean } | null>(null)

  // "Fit" shows the whole map: as large as the box allows in both width and height.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => {
      const h = full ? el.clientHeight : window.innerHeight * 0.76
      setFit(Math.max(0.1, Math.min(1.2, (el.clientWidth - 2) / WIDTH, (h - 2) / HEIGHT)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [full])
  const scale = zoom ?? fit
  const scaleRef = useRef(scale)

  /** Zoom keeping the point under (cx, cy) (canvas coordinates; default: centre) where it was. */
  const zoomTo = (next: number, cx?: number, cy?: number) => {
    const el = wrap.current
    const prev = scaleRef.current
    const z = Math.max(0.1, Math.min(2.5, next))
    if (!el) return setZoom(z)
    const ax = cx ?? el.clientWidth / 2
    const ay = cy ?? el.clientHeight / 2
    const ux = (el.scrollLeft + ax) / prev
    const uy = (el.scrollTop + ay) / prev
    setZoom(z)
    requestAnimationFrame(() => {
      el.scrollLeft = ux * z - ax
      el.scrollTop = uy * z - ay
    })
  }
  const zoomRef = useRef(zoomTo)
  useEffect(() => {
    scaleRef.current = scale
    zoomRef.current = zoomTo
  })

  // Ctrl/Cmd + scroll (and trackpad pinch, which browsers report the same way) zooms at the pointer.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomRef.current(scaleRef.current * Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [full])

  const focus = hover ?? selected
  const lit = useMemo(() => (focus ? lineage(focus, deep && !hover) : null), [focus, deep, hover])
  const edgeLit = (e: ArchEdge) => !!lit && lit.edges.has(e)
  /** In full-lineage mode only the selected box's own edges get labels, to keep it legible. */
  const labelLit = (e: ArchEdge) => edgeLit(e) && (e.from === focus || e.to === focus)

  const node = selected ? byId.get(selected)! : null
  const inputs = node ? EDGES.filter((e) => e.to === node.id || (e.both && e.from === node.id)) : []
  const outputs = node ? EDGES.filter((e) => e.from === node.id || (e.both && e.to === node.id)) : []
  const other = (e: ArchEdge, id: string) => byId.get(e.from === id ? e.to : e.from)!

  return (
    <div className="arch">
      <div className={`card arch-card ${full ? 'full' : ''}`}>
        <div className="arch-toolbar">
          <div className="arch-legend">
            {(Object.keys(KIND_LABEL) as NodeKind[]).map((k) => (
              <span key={k} className="arch-chip"><Icon kind={k} size={13} />{KIND_LABEL[k]}</span>
            ))}
            <span className="arch-chip"><svg width="22" height="8" aria-hidden><line x1="1" y1="4" x2="21" y2="4" stroke="var(--text-2)" strokeWidth="1.6" /></svg>data</span>
            <span className="arch-chip"><svg width="22" height="8" aria-hidden><line x1="1" y1="4" x2="21" y2="4" stroke="var(--text-2)" strokeWidth="1.6" strokeDasharray="4 3" /></svg>rule or planned</span>
          </div>
          <div className="card-actions">
            <button className={`btn xs ${deep ? 'on' : 'ghost'}`} onClick={() => setDeep(!deep)} title="Highlight everything upstream and downstream of the selected box">Full lineage</button>
            <button className={`btn xs ${labels ? 'on' : 'ghost'}`} onClick={() => setLabels(!labels)}>All labels</button>
            <span className="arch-zoom">
              <button className="btn xs ghost" onClick={() => zoomTo(scale / 1.25)} aria-label="Zoom out">−</button>
              <span className="mono small muted" aria-live="polite">{Math.round(scale * 100)}%</span>
              <button className="btn xs ghost" onClick={() => zoomTo(scale * 1.25)} aria-label="Zoom in">+</button>
            </span>
            <button className={`btn xs ${zoom == null ? 'on' : 'ghost'}`} onClick={() => setZoom(null)} title="Show the whole map">Fit</button>
            <button className="btn xs ghost" onClick={() => { setFull(!full); setZoom(null) }}>{full ? 'Exit full screen' : 'Full screen'}</button>
          </div>
        </div>

        <div className="arch-stage">
        <div
          className="arch-canvas"
          ref={wrap}
          onPointerDown={(e) => {
            const el = wrap.current!
            drag.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: false }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d || !(e.buttons & 1)) return
            const dx = e.clientX - d.x
            const dy = e.clientY - d.y
            if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true
            if (d.moved) {
              wrap.current!.scrollLeft = d.sl - dx
              wrap.current!.scrollTop = d.st - dy
            }
          }}
          onPointerUp={() => setTimeout(() => (drag.current = null))}
          onClickCapture={(e) => { if (drag.current?.moved) { e.stopPropagation(); drag.current = null } }}
        >
          <svg width={WIDTH * scale} height={HEIGHT * scale} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="System map of HYROX Performance Lab" onClick={() => setSelected(null)}>
            <defs>
              <pattern id="arch-dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" fill="var(--line-2)" /></pattern>
              {(['dim', 'base', 'lit'] as const).map((m) => (
                <marker key={m} id={`arch-arrow-${m}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,1 L9,5 L0,9 z" fill={m === 'lit' ? 'var(--accent)' : m === 'base' ? 'var(--text-3)' : 'var(--line-2)'} />
                </marker>
              ))}
            </defs>
            <rect width={WIDTH} height={HEIGHT} fill="url(#arch-dots)" />
            {LANES.map((l, i) => (
              <g key={l.id}>
                {i % 2 === 1 && <rect x={i * LANE_W} y={0} width={LANE_W} height={HEIGHT} fill="var(--surface-2)" opacity="0.45" />}
                <text x={i * LANE_W + PAD_X} y={26} className="arch-lane">{l.label.toUpperCase()}</text>
                <text x={i * LANE_W + PAD_X} y={42} className="arch-lane-sub">{l.sub}</text>
              </g>
            ))}

            {EDGES.map((e, i) => {
              const p = PATHS.get(e)!
              const on = edgeLit(e)
              const dim = !!lit && !on
              const dashed = e.kind === 'control' || e.kind === 'planned'
              const m = on ? 'lit' : dim || e.minor ? 'dim' : 'base'
              return (
                <path key={i} d={p.d} fill="none" stroke={on ? 'var(--accent)' : dim || e.minor ? 'var(--line-2)' : 'var(--text-3)'} strokeWidth={on ? 1.8 : 1.2} strokeDasharray={dashed ? '5 4' : undefined} opacity={dim ? 0.35 : e.minor && !on ? 0.6 : 1} markerEnd={`url(#arch-arrow-${m})`} markerStart={e.both ? `url(#arch-arrow-${m})` : undefined} />
              )
            })}

            {NODES.map((n) => {
              const { x, y } = pos(n)
              const isSel = selected === n.id
              const dim = !!lit && !lit.nodes.has(n.id)
              const planned = n.status === 'planned'
              return (
                <g
                  key={n.id}
                  className="arch-node"
                  transform={`translate(${x},${y})`}
                  opacity={dim ? 0.3 : 1}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.label}, ${KIND_LABEL[n.kind]}`}
                  aria-pressed={isSel}
                  onClick={(ev) => { ev.stopPropagation(); setSelected(isSel ? null : n.id) }}
                  onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSelected(isSel ? null : n.id) } }}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <rect width={NODE_W} height={NODE_H} rx="8" fill="var(--surface)" stroke={isSel ? 'var(--accent)' : planned ? 'var(--text-3)' : 'var(--line-2)'} strokeWidth={isSel ? 1.6 : 1} strokeDasharray={planned ? '5 4' : undefined} />
                  <rect x="0" y="8" width="3" height={NODE_H - 16} rx="1.5" fill={KIND_COLOR[n.kind]} />
                  <rect x="10" y="12" width="26" height="26" rx="6" fill="var(--surface-3)" />
                  <g transform="translate(14,16)"><Icon kind={n.kind} size={18} /></g>
                  <text x="44" y="21" className="arch-kind">{(planned ? 'Planned · ' : '') + KIND_LABEL[n.kind].toUpperCase()}</text>
                  <text x="44" y="37" className="arch-label">{n.label}</text>
                </g>
              )
            })}

            {EDGES.map((e, i) => {
              const on = labelLit(e)
              if (!(on || (labels && !e.minor && !lit))) return null
              const p = PATHS.get(e)!
              const w = e.label.length * 5.6 + 12
              return (
                <g key={`l${i}`} transform={`translate(${p.mx},${p.my})`} pointerEvents="none">
                  <rect x={-w / 2} y={-9} width={w} height={18} rx="9" fill="var(--bg)" stroke={on ? 'var(--accent)' : 'var(--line-2)'} />
                  <text textAnchor="middle" y="3.5" className="arch-edge-label">{e.label}</text>
                </g>
              )
            })}
          </svg>
        </div>
        {node && (
          <div className="arch-detail">
            <button className="btn xs ghost arch-close" onClick={() => setSelected(null)} aria-label="Close details">×</button>
            <div className="row gap"><span className="arch-tile"><Icon kind={node.kind} size={18} /></span><div><div className="arch-kind-html">{node.status === 'planned' ? 'Planned · ' : ''}{KIND_LABEL[node.kind]} · {LANES.find((l) => l.id === node.lane)!.label}</div><h2>{node.label}</h2></div></div>
            <p className="muted" style={{ margin: 0 }}>{node.summary}</p>
            <Section title="Files">
              {node.files.length ? (
                <ul className="plain">{node.files.map((f) => <li key={f}><a className="mono small" href={`${REPO_URL}/blob/main/${f}`} target="_blank" rel="noreferrer">{f}</a></li>)}</ul>
              ) : <span className="muted small">Outside the code (data you bring in, or not built yet).</span>}
            </Section>
            <Section title={`Comes from (${inputs.length})`}>
              <Links edges={inputs} id={node.id} other={other} onPick={setSelected} />
            </Section>
            <Section title={`Feeds (${outputs.length})`}>
              <Links edges={outputs} id={node.id} other={other} onPick={setSelected} />
            </Section>
          </div>
        )}
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Read left to right: what you bring in is parsed, saved in your browser, run through the race and fatigue model, analysed and shown on the pages, while the white paper and checks keep every change explained before it ships. {NODES.length} components, {EDGES.length} connections, {NODES.filter((n) => n.status === 'planned').length} planned. Hover a box for its connections, click it for files. Drag to pan; zoom with the buttons or Ctrl/⌘ + scroll. Edit it in <code>src/architecture/graph.ts</code>; it is also exported to <a href={`${REPO_URL}/blob/main/docs/ARCHITECTURE.md`} target="_blank" rel="noreferrer">docs/ARCHITECTURE.md</a>.
        </p>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="side-label" style={{ padding: 0 }}>{title}</div>
      {children}
    </div>
  )
}

function Links({ edges, id, other, onPick }: { edges: ArchEdge[]; id: string; other: (e: ArchEdge, id: string) => ArchNode; onPick: (id: string) => void }) {
  if (!edges.length) return <span className="muted small">Nothing.</span>
  return (
    <ul className="plain">
      {edges.map((e, i) => {
        const n = other(e, id)
        return (
          <li key={i} className="row gap small">
            <Icon kind={n.kind} size={13} />
            <button className="btn link small" onClick={() => onPick(n.id)}>{n.label}</button>
            <span className="muted">{e.label}</span>
          </li>
        )
      })}
    </ul>
  )
}
