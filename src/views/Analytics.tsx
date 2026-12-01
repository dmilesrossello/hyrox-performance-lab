import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../state/store'
import { Card, Info } from '../components/ui'
import { formatDuration } from '../engine/time'
import { fatigueCosts, improvementOpportunities, runDecayProfile, weaknessProfile } from '../engine/analytics'
import { benchmarksFor } from '../engine/benchmarks'
import { evaluateRace } from '../engine/race'
import { C, SERIES, axisProps, tooltipStyle } from '../components/chartTheme'

const fmt = (v: unknown) => formatDuration(Number(v))

export function Analytics() {
  const { data, result, prediction, benchmarks } = useStore()
  const plan = data.activePlan
  const bms = useMemo(() => benchmarksFor(benchmarks, plan.division.id, data.settings.benchmarkAgeGroup), [benchmarks, plan.division.id, data.settings.benchmarkAgeGroup])
  const weakness = useMemo(() => weaknessProfile(plan, result, bms), [plan, result, bms])
  const opps = useMemo(() => improvementOpportunities(plan), [plan])
  const costs = useMemo(() => fatigueCosts(plan), [plan])
  const decay = runDecayProfile(result)

  const breakdown = [
    ...result.segments.map((s) => ({ name: s.kind === 'run' ? `R${s.index + 1}` : s.name.split(' ')[0], full: s.name, sec: s.timeSec, kind: s.kind })),
    { name: 'Rox', full: 'Roxzone', sec: result.totals.roxzoneSec, kind: 'roxzone' },
  ]
  const color = (k: string) => (k === 'run' ? C.run : k === 'station' ? C.station : C.roxzone)

  const trace = result.segments.map((s, i) => ({ name: s.kind === 'run' ? `R${s.index + 1}` : s.name.split(' ')[0], legs: +result.fatigueTrace[i].legs.toFixed(2), grip: +result.fatigueTrace[i].grip.toFixed(2), systemic: +result.fatigueTrace[i].systemic.toFixed(2) }))

  const weakData = weakness
    .filter((w) => w.key !== 'roxzone' && w.key !== 'run1')
    .map((w) => ({ name: w.name.replace('Burpee Broad Jumps', 'BBJ').replace('Sandbag ', '').replace('Farmers Carry', 'Farmers'), 'Fatigue loss here': Math.round(w.fatigueSec), 'Fatigue caused later': Math.round(w.downstreamSec) }))
    .sort((a, b) => b['Fatigue loss here'] + b['Fatigue caused later'] - (a['Fatigue loss here'] + a['Fatigue caused later']))
  const withBenchmarks = weakness.filter((w) => w.benchmarkSec != null)
  const totalBm = bms.find((b) => b.metric === 'total')

  const scen = data.scenarios.map((s) => ({ name: s.name, sec: evaluateRace(s.plan).totals.totalSec }))
  const scenData = [
    { name: 'Optimistic', sec: prediction.optimisticSec },
    { name: 'Realistic', sec: prediction.realistic.totals.totalSec },
    { name: 'Conservative', sec: prediction.conservativeSec },
    { name: 'Calculator', sec: result.totals.totalSec },
    ...scen,
  ]

  const history = useMemo(() => {
    const rows = new Map<string, { date: string; realistic?: number; optimistic?: number; conservative?: number; race?: number }>()
    for (const p of data.predictions) rows.set(p.date + p.id, { date: p.date, realistic: p.realisticSec, optimistic: p.optimisticSec, conservative: p.conservativeSec })
    for (const r of data.races) rows.set(r.date + r.id, { date: r.date, race: r.totalSec })
    return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date))
  }, [data.predictions, data.races])

  return (
    <div className="analytics-grid">
      <Card title="A · Race breakdown" subtitle="Time in each run, station and Roxzone (current calculator plan).">
        <div className="chart-h">
          <ResponsiveContainer>
            <BarChart data={breakdown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={3}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="name" {...axisProps} interval={0} angle={-40} textAnchor="end" height={50} />
              <YAxis {...axisProps} tickFormatter={fmt} width={44} />
              <Tooltip {...tooltipStyle} formatter={fmt} labelFormatter={(_, p) => p?.[0]?.payload?.full ?? ''} />
              <Bar isAnimationActive={false} dataKey="sec" name="Time" radius={[4, 4, 0, 0]}>
                {breakdown.map((d, i) => <Cell key={i} fill={color(d.kind)} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="split-legend small"><span><i style={{ background: C.run }} />Runs</span><span><i style={{ background: C.station }} />Stations</span><span><i style={{ background: C.roxzone }} />Roxzone</span></div>
      </Card>

      <Card title="B · Performance weaknesses" subtitle="Where fatigue costs you time: slowdown inside each segment plus the extra time each station causes later (model estimate).">
        <div className="chart-h tall">
          <ResponsiveContainer>
            <BarChart data={weakData} layout="vertical" margin={{ left: 4, right: 16 }} barCategoryGap={4}>
              <CartesianGrid stroke={C.grid} horizontal={false} />
              <XAxis type="number" {...axisProps} tickFormatter={fmt} />
              <YAxis type="category" dataKey="name" {...axisProps} width={78} interval={0} />
              <Tooltip {...tooltipStyle} formatter={fmt} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar isAnimationActive={false} dataKey="Fatigue loss here" stackId="a" fill={C.run} stroke="#15171a" strokeWidth={2} />
              <Bar isAnimationActive={false} dataKey="Fatigue caused later" stackId="a" fill={C.station} stroke="#15171a" strokeWidth={2} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {totalBm && (
          <p className="small">
            Finish vs {totalBm.label}: {formatDuration(result.totals.totalSec, { forceHours: true })} vs {formatDuration(totalBm.valueSec, { forceHours: true })} ({result.totals.totalSec < totalBm.valueSec ? 'faster' : 'slower'} by {formatDuration(Math.abs(result.totals.totalSec - totalBm.valueSec))}).
          </p>
        )}
        {withBenchmarks.length ? (
          <ul className="plain small">
            {withBenchmarks.map((w) => <li key={w.key}>{w.name}: {formatDuration(w.athleteSec)} vs {formatDuration(w.benchmarkSec!)} ({w.gapPct! > 0 ? '+' : ''}{w.gapPct!.toFixed(0)}%, {w.benchmarkLabel})</li>)}
          </ul>
        ) : (
          <Info>No verified per-station benchmark for {plan.division.name} is loaded, so station weaknesses are measured by fatigue cost rather than against other athletes. Import a split dataset in Benchmarks to compare station by station.</Info>
        )}
      </Card>

      <Card title="C · Running decay" subtitle="Actual pace per run vs fresh base pace. Each station hits the next run differently.">
        <div className="chart-h">
          <ResponsiveContainer>
            <LineChart data={decay} margin={{ top: 8, right: 12, left: 0 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="name" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={fmt} domain={['dataMin - 10', 'dataMax + 10']} width={44} reversed />
              <Tooltip {...tooltipStyle} formatter={(v, n) => [formatDuration(Number(v)) + '/km', n]} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line isAnimationActive={false} dataKey="paceSec" name="Race pace" stroke={C.run} strokeWidth={2} dot={{ r: 4, fill: C.run, stroke: '#15171a', strokeWidth: 2 }} />
              <Line isAnimationActive={false} dataKey="basePaceSec" name="Fresh base" stroke={C.muted} strokeWidth={2} strokeDasharray="4 4" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="table-wrap">
          <table className="data-table compact">
            <thead><tr><th /><th>Pace</th><th>vs Run 1</th><th>Caused by</th></tr></thead>
            <tbody>
              {decay.map((d, i) => (
                <tr key={d.name}><td>{d.name}</td><td className="mono">{formatDuration(d.paceSec)}</td><td className="mono">{d.vsRun1Pct >= 0 ? '+' : ''}{d.vsRun1Pct.toFixed(1)}%</td><td className="small muted">{i === 0 ? 'fresh' : `after ${result.stations[i - 1].name}`}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="sub-h">Fatigue state through the race</h3>
        <div className="chart-h">
          <ResponsiveContainer>
            <LineChart data={trace} margin={{ top: 8, right: 12, left: 0 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="name" {...axisProps} interval={1} />
              <YAxis {...axisProps} width={32} />
              <Tooltip {...tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line isAnimationActive={false} dataKey="legs" name="Legs" stroke={C.legs} strokeWidth={2} dot={false} />
              <Line isAnimationActive={false} dataKey="grip" name="Grip" stroke={C.grip} strokeWidth={2} dot={false} />
              <Line isAnimationActive={false} dataKey="systemic" name="Systemic" stroke={C.systemic} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="D · Scenario comparison" subtitle="Prediction range, calculator and saved scenarios.">
        <div className="chart-h tall">
          <ResponsiveContainer>
            <BarChart data={scenData} layout="vertical" margin={{ left: 4, right: 24 }} barCategoryGap={6}>
              <CartesianGrid stroke={C.grid} horizontal={false} />
              <XAxis type="number" {...axisProps} tickFormatter={fmt} domain={[(min: number) => Math.floor((min * 0.9) / 300) * 300, 'auto']} />
              <YAxis type="category" dataKey="name" {...axisProps} width={130} interval={0} />
              <Tooltip {...tooltipStyle} formatter={(v) => formatDuration(Number(v), { forceHours: true })} />
              {data.profile.targetSec && <ReferenceLine x={data.profile.targetSec} stroke={C.accent} strokeDasharray="4 4" label={{ value: 'Target', fill: C.accent, fontSize: 11, position: 'top' }} />}
              <Bar isAnimationActive={false} dataKey="sec" name="Finish" radius={[0, 4, 4, 0]}>
                {scenData.map((_, i) => <Cell key={i} fill={i < 3 ? SERIES[0] : i === 3 ? SERIES[2] : SERIES[1]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="E · Improvement opportunities" subtitle="Total race time saved for each minute you take out of an area, including less fatigue later. Higher = better return.">
        <div className="chart-h tall">
          <ResponsiveContainer>
            <BarChart data={opps.map((o) => ({ name: o.name, Direct: 60, 'Fatigue knock-on': Math.max(0, Math.round(o.knockOnSec)) }))} layout="vertical" margin={{ left: 4, right: 16 }} barCategoryGap={4}>
              <CartesianGrid stroke={C.grid} horizontal={false} />
              <XAxis type="number" {...axisProps} tickFormatter={(v) => `${v}s`} />
              <YAxis type="category" dataKey="name" {...axisProps} width={120} interval={0} />
              <Tooltip {...tooltipStyle} formatter={(v) => `${v} s`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar isAnimationActive={false} dataKey="Direct" stackId="a" fill={C.run} stroke="#15171a" strokeWidth={2} />
              <Bar isAnimationActive={false} dataKey="Fatigue knock-on" stackId="a" fill={C.station} stroke="#15171a" strokeWidth={2} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="table-wrap">
          <table className="data-table compact">
            <thead><tr><th>Area</th><th>Saving per 1 min</th><th>Saving per 1%</th></tr></thead>
            <tbody>{opps.map((o) => <tr key={o.key}><td>{o.name}</td><td className="mono">{o.savingPerMinuteSec.toFixed(0)} s</td><td className="mono">{o.savingPerPctSec.toFixed(1)} s</td></tr>)}</tbody>
          </table>
        </div>
        <p className="small muted">Most fatiguing station (later cost): {[...costs].sort((a, b) => b.downstreamSec - a.downstreamSec)[0].name}.</p>
      </Card>

      <Card title="F · Race progression" subtitle="Saved predictions and logged race results over time. Test-by-test progress is in Testing.">
        {history.length >= 1 ? (
          <div className="chart-h">
            <ResponsiveContainer>
              <ComposedChart data={history} margin={{ top: 8, right: 12, left: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="date" {...axisProps} />
                <YAxis {...axisProps} tickFormatter={(v) => formatDuration(v, { forceHours: true })} width={58} domain={['auto', 'auto']} />
                <Tooltip {...tooltipStyle} formatter={(v) => formatDuration(Number(v), { forceHours: true })} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line isAnimationActive={false} dataKey="realistic" name="Predicted" stroke={C.run} strokeWidth={2} connectNulls dot={{ r: 4, fill: C.run }} />
                <Line isAnimationActive={false} dataKey="optimistic" name="Optimistic" stroke={C.muted} strokeDasharray="3 3" connectNulls dot={false} />
                <Line isAnimationActive={false} dataKey="conservative" name="Conservative" stroke={C.muted} strokeDasharray="3 3" connectNulls dot={false} />
                <Scatter isAnimationActive={false} dataKey="race" name="Actual result" fill={C.station} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="muted">Save a prediction (Prediction tab) or log a race to start your progression chart.</p>
        )}
      </Card>
    </div>
  )
}
