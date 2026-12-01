import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../state/store'
import { Badge, Card, Delta } from '../components/ui'
import { evaluateRace } from '../engine/race'
import { compareResults, type Scenario } from '../engine/scenarios'
import { formatDuration, formatPace } from '../engine/time'
import { improveEverything, improveFatigue, improveRoxzone, improveRunning, improveStations } from '../engine/levers'
import { newId } from '../engine/records'
import type { RacePlan } from '../engine/model'
import { C, axisProps, tooltipStyle } from '../components/chartTheme'

const today = () => new Date().toISOString().slice(0, 10)

const TEMPLATES: { name: string; notes: string; make: (p: RacePlan) => RacePlan }[] = [
  { name: 'B - Improved running', notes: 'Running 5% faster, stations unchanged.', make: (p) => improveRunning(p, 0.05) },
  { name: 'C - Improved stations', notes: 'All stations 8% faster, running unchanged.', make: (p) => improveStations()(p, 0.08) },
  { name: 'D - Ideal race', notes: 'Everything 4% faster, fatigue sensitivity -20%, Roxzone -30%.', make: (p) => improveRoxzone(improveFatigue(improveEverything(p, 0.04), 0.2), 0.3) },
]

export function Scenarios({ goTo }: { goTo: (t: string) => void }) {
  const { data, update, plan: calcPlan } = useStore()
  const results = useMemo(() => data.scenarios.map((s) => ({ s, r: evaluateRace(s.plan) })), [data.scenarios])
  const [baseId, setBaseId] = useState<string | null>(null)
  const [cmpId, setCmpId] = useState<string | null>(null)
  const base = results.find((x) => x.s.id === baseId) ?? results[0]
  const cmp = results.find((x) => x.s.id === cmpId) ?? results.find((x) => x !== base)

  const add = (name: string, plan: RacePlan, notes = '') =>
    update((d) => d.scenarios.push({ id: newId('scn'), name, notes, createdAt: today(), updatedAt: today(), plan: structuredClone(plan) }))
  const patch = (id: string, fn: (s: Scenario) => void) =>
    update((d) => {
      const s = d.scenarios.find((x) => x.id === id)
      if (s) {
        fn(s)
        s.updatedAt = today()
      }
    })

  const chartData = results.map(({ s, r }) => ({ name: s.name, Running: Math.round(r.totals.runSec), Stations: Math.round(r.totals.stationSec), Roxzone: Math.round(r.totals.roxzoneSec) }))
  const comparison = base && cmp ? compareResults(base.r, cmp.r) : null

  return (
    <div className="stack">
      <Card
        title="Scenario simulator"
        subtitle="Each scenario keeps its own full race plan. Load one into the calculator to edit any segment, then save it back."
        actions={
          <div className="row gap wrap">
            <button className="btn" onClick={() => add(`Calculator ${today()}`, calcPlan)}>+ From calculator</button>
            {TEMPLATES.map((t) => (
              <button key={t.name} className="btn ghost xs" onClick={() => add(t.name, t.make(base ? base.s.plan : calcPlan), t.notes)} title={`${t.notes} Based on ${base ? base.s.name : 'the calculator'}.`}>
                + {t.name.slice(4)}
              </button>
            ))}
            <button className="btn ghost xs" onClick={() => goTo('target')}>+ Target race (from Target)</button>
          </div>
        }
      >
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Scenario</th>
                <th>Finish</th>
                <th>Running</th>
                <th>Stations</th>
                <th>Roxzone</th>
                <th>Avg pace</th>
                <th>vs baseline</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {results.map(({ s, r }) => {
                const d = base ? r.totals.totalSec - base.r.totals.totalSec : 0
                return (
                  <tr key={s.id} className={s.id === base?.s.id ? 'hl' : ''}>
                    <td>
                      <input className="input inline-edit" value={s.name} aria-label="Scenario name" onChange={(e) => patch(s.id, (x) => (x.name = e.target.value))} />
                      <input className="input inline-edit small muted" value={s.notes} placeholder="notes" aria-label="Scenario notes" onChange={(e) => patch(s.id, (x) => (x.notes = e.target.value))} />
                      <div className="small muted">{s.plan.division.name} · updated {s.updatedAt}</div>
                    </td>
                    <td className="mono strong">{formatDuration(r.totals.totalSec, { forceHours: true })}</td>
                    <td className="mono">{formatDuration(r.totals.runSec)}</td>
                    <td className="mono">{formatDuration(r.totals.stationSec)}</td>
                    <td className="mono">{formatDuration(r.totals.roxzoneSec)}</td>
                    <td className="mono">{formatPace(r.totals.avgRunPaceSec)}</td>
                    <td>{s.id === base?.s.id ? <Badge>baseline</Badge> : <><Delta sec={d} /> <span className="small muted">{((d / base!.r.totals.totalSec) * 100).toFixed(1)}%</span></>}</td>
                    <td className="row-actions">
                      <button className="btn xs" onClick={() => { update((dd) => { dd.activePlan = structuredClone(s.plan); dd.settings.linkCalculator = false }); goTo('calculator') }}>Edit in calculator</button>
                      <button className="btn xs ghost" title="Overwrite this scenario with the current calculator plan" onClick={() => window.confirm(`Overwrite "${s.name}" with the calculator plan?`) && patch(s.id, (x) => (x.plan = structuredClone(calcPlan)))}>Save calculator here</button>
                      <button className="btn xs ghost" onClick={() => setBaseId(s.id)}>Set baseline</button>
                      <button className="btn xs ghost" onClick={() => add(`${s.name} (copy)`, s.plan, s.notes)}>Duplicate</button>
                      <button className="btn xs ghost danger" onClick={() => window.confirm(`Delete "${s.name}"?`) && update((dd) => (dd.scenarios = dd.scenarios.filter((x) => x.id !== s.id)))}>Delete</button>
                    </td>
                  </tr>
                )
              })}
              {!results.length && <tr><td colSpan={8} className="muted">No scenarios yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      {results.length > 0 && (
        <Card title="Side-by-side" subtitle="Finish time split into running, stations and Roxzone.">
          <div className="chart-h tall">
            <ResponsiveContainer>
              <BarChart data={chartData} layout="vertical" margin={{ left: 8, right: 16 }} barCategoryGap={10}>
                <CartesianGrid stroke={C.grid} horizontal={false} />
                <XAxis type="number" {...axisProps} tickFormatter={(v) => formatDuration(v)} />
                <YAxis type="category" dataKey="name" {...axisProps} width={150} />
                <Tooltip {...tooltipStyle} formatter={(v) => formatDuration(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12, color: C.axis }} />
                <Bar isAnimationActive={false} dataKey="Running" stackId="a" fill={C.run} stroke={C.surface} strokeWidth={2} />
                <Bar isAnimationActive={false} dataKey="Stations" stackId="a" fill={C.station} stroke={C.surface} strokeWidth={2} />
                <Bar isAnimationActive={false} dataKey="Roxzone" stackId="a" fill={C.roxzone} stroke={C.surface} strokeWidth={2} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {comparison && base && cmp && (
        <Card
          title="Detailed comparison"
          actions={
            <div className="row gap">
              <select className="input" value={base.s.id} onChange={(e) => setBaseId(e.target.value)} aria-label="Baseline scenario">
                {results.map(({ s }) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <span className="muted">vs</span>
              <select className="input" value={cmp.s.id} onChange={(e) => setCmpId(e.target.value)} aria-label="Comparison scenario">
                {results.map(({ s }) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          }
        >
          <div className="stat-row">
            <div className="stat"><div className="stat-label">Finish</div><div className="stat-value"><Delta sec={comparison.totalDeltaSec} /></div><div className="stat-sub">{comparison.totalDeltaPct.toFixed(2)}%</div></div>
            <div className="stat"><div className="stat-label">Running</div><div className="stat-value"><Delta sec={comparison.runDeltaSec} /></div></div>
            <div className="stat"><div className="stat-label">Stations</div><div className="stat-value"><Delta sec={comparison.stationDeltaSec} /></div></div>
            <div className="stat"><div className="stat-label">Roxzone</div><div className="stat-value"><Delta sec={comparison.roxzoneDeltaSec} /></div></div>
          </div>
          <h3 className="sub-h">Biggest differences</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Segment</th><th>{base.s.name}</th><th>{cmp.s.name}</th><th>Difference</th></tr></thead>
              <tbody>
                {comparison.segments.filter((x) => Math.abs(x.deltaSec) >= 0.5).map((x) => (
                  <tr key={x.key}><td>{x.name}</td><td className="mono">{formatDuration(x.aSec)}</td><td className="mono">{formatDuration(x.bSec)}</td><td><Delta sec={x.deltaSec} /></td></tr>
                ))}
                {comparison.segments.every((x) => Math.abs(x.deltaSec) < 0.5) && <tr><td colSpan={4} className="muted">These scenarios are identical.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
