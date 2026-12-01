import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../state/store'
import { Card, Stat } from './ui'
import { parseFit, type FitActivity } from '../engine/fit'
import { analyseFit, fitToTests, guessRoles, type LapRole } from '../engine/fitAnalysis'
import { STATION_IDS, STATION_META } from '../engine/standards'
import { formatDuration, formatPace } from '../engine/time'
import { C, axisProps, tooltipStyle } from './chartTheme'

const pctText = (v: number | null, good = 5) =>
  v == null ? { text: 'n/a', tone: undefined } : { text: `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`, tone: v <= good ? ('good' as const) : ('bad' as const) }

export function FitImportPanel({ onDone, track }: { onDone: () => void; track: (label: string) => void }) {
  const { update, data, plan } = useStore()
  const [act, setAct] = useState<FitActivity | null>(null)
  const [roles, setRoles] = useState<LapRole[]>([])
  const [fileName, setFileName] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const analysis = useMemo(() => (act ? analyseFit(act, roles) : null), [act, roles])
  const tests = useMemo(() => (act && analysis ? fitToTests(act, analysis, fileName, roles, plan.division.runDistanceM) : []), [act, analysis, fileName, roles, plan.division.runDistanceM])
  const hrSeries = useMemo(() => {
    if (!act) return []
    const step = Math.max(1, Math.floor(act.records.length / 300))
    return act.records.filter((_, i) => i % step === 0 && act.records[i].hr).map((r) => ({ min: +(r.t / 60).toFixed(1), hr: r.hr }))
  }, [act])

  const load = async (f: File) => {
    try {
      const a = parseFit(await f.arrayBuffer())
      if (!a.laps.length && !a.records.length) throw new Error('No laps or samples found in this file.')
      setAct(a)
      setRoles(guessRoles(a))
      setFileName(f.name)
      setErr(null)
    } catch (x) {
      setAct(null)
      setErr((x as Error).message)
    }
  }

  const dec = pctText(analysis?.decouplingPct ?? null)
  const drift = pctText(analysis?.cardiacDriftPct ?? null)
  const fade = pctText(analysis?.fadePct ?? null, 3)

  return (
    <Card
      title="Watch files (FIT)"
      subtitle="Upload a .fit activity from Garmin, COROS, Polar, Suunto or Wahoo. Use lap button presses for each run and station. The file is read in your browser and never uploaded."
    >
      <input type="file" accept=".fit,application/vnd.ant.fit,application/octet-stream" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = '' }} />
      {err && <p className="error small">{err}</p>}
      {act && analysis && (
        <>
          <div className="kpis">
            <Stat label="Activity" value={act.startTime ? act.startTime.toISOString().slice(0, 10) : '-'} sub={`${act.sport ?? 'activity'} · ${act.laps.length} laps`} />
            <Stat label="Aerobic decoupling" value={<span className={dec.tone}>{dec.text}</span>} sub="Pace per heartbeat, 1st vs 2nd half. Under 5% is durable." />
            <Stat label="Cardiac drift" value={<span className={drift.tone}>{drift.text}</span>} sub="Run efficiency, first vs last run laps" />
            <Stat label="Run fade" value={<span className={fade.tone}>{fade.text}</span>} sub="Last two vs first two run laps" />
          </div>
          {hrSeries.length > 10 && (
            <div className="chart-h short">
              <ResponsiveContainer>
                <AreaChart data={hrSeries} margin={{ left: -16, right: 8, top: 4 }}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="min" {...axisProps} unit=" min" />
                  <YAxis {...axisProps} domain={['dataMin - 5', 'dataMax + 5']} />
                  <Tooltip {...tooltipStyle} formatter={(v) => [`${v} bpm`, 'Heart rate']} labelFormatter={(l) => `${l} min`} />
                  <Area isAnimationActive={false} dataKey="hr" stroke={C.bad} fill={C.bad} fillOpacity={0.12} strokeWidth={1.5} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="small muted">Check what each lap was. Runs are detected from speed and distance; in a run / station / run pattern the stations are labelled in race order. Run, SkiErg, Run, Sled Push... from the start is saved as a benchmark workout.</p>
          <div className="table-wrap">
            <table className="data-table compact">
              <thead><tr><th>Lap</th><th>What</th><th>Time</th><th>Distance</th><th>Pace</th><th>Avg HR</th></tr></thead>
              <tbody>
                {act.laps.map((l, i) => (
                  <tr key={i}>
                    <td className="mono muted">{i + 1}</td>
                    <td>
                      <select className="input" value={roles[i]} aria-label={`Lap ${i + 1} type`} onChange={(e) => setRoles(roles.map((r, k) => (k === i ? (e.target.value as LapRole) : r)))}>
                        <option value="run">Run</option>
                        {STATION_IDS.map((id) => <option key={id} value={id}>{STATION_META[id].name}</option>)}
                        <option value="rest">Rest / Roxzone</option>
                        <option value="ignore">Ignore</option>
                      </select>
                    </td>
                    <td className="mono">{formatDuration(l.timerSec)}</td>
                    <td className="mono">{l.distanceM ? `${Math.round(l.distanceM)} m` : '-'}</td>
                    <td className="mono">{roles[i] === 'run' && l.distanceM ? formatPace(l.timerSec / (l.distanceM / 1000)) : ''}</td>
                    <td className="mono">{l.avgHr ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {analysis.hybrid.length > 0 && (
            <ul className="plain small">
              {analysis.hybrid.map((h, i) => (
                <li key={i}>Run after {STATION_META[h.afterStation].name}: {formatPace(h.paceSecPerKm)}, <span className={h.slowdownPct > 5 ? 'bad' : 'good'}>{h.slowdownPct >= 0 ? '+' : ''}{h.slowdownPct.toFixed(1)}%</span> vs your first run</li>
              ))}
            </ul>
          )}
          <div className="row gap wrap">
            <button
              className="btn primary"
              disabled={!tests.length && analysis.decouplingPct == null}
              onClick={() => {
                track(`Watch file ${fileName}`)
                const toSave = tests.length ? tests : fitToTestsFallback(act, analysis.decouplingPct, analysis.cardiacDriftPct, fileName)
                update((d) => d.tests.push(...toSave))
                setAct(null)
                onDone()
              }}
            >
              Save to {data.profile.name || 'my'} tests ({tests.length || 1})
            </button>
            <span className="small muted">
              {tests.length
                ? tests.map((t) => (t.category === 'stage_sim' ? `${t.reps}-stage benchmark workout (stations in race order, with heart rate per stage)` : t.category === 'intervals' ? `${t.splitsSec.length} x run laps` : `run after ${STATION_META[t.afterStationId!].short}`)).join(' · ')
                : 'Durability metrics only (no usable run laps).'}
              . Decoupling and drift feed your endurance factor.
            </span>
          </div>
        </>
      )}
    </Card>
  )
}

/** A steady run without laps: keep only the durability metrics as a custom record. */
function fitToTestsFallback(act: FitActivity, decouplingPct: number | null, cardiacDriftPct: number | null, fileName: string) {
  const date = (act.startTime ?? new Date()).toISOString().slice(0, 10)
  return [
    {
      id: `test_${Date.now().toString(36)}`,
      date,
      category: 'custom' as const,
      distanceM: act.totalDistanceM,
      reps: null,
      stationId: null,
      afterStationId: null,
      resultSec: Math.round(act.totalElapsedSec ?? 0),
      splitsSec: [],
      loadKg: null,
      restSec: null,
      condition: 'fresh' as const,
      avgHr: act.avgHr,
      maxHr: act.maxHr,
      customName: 'Watch: durability',
      notes: `From watch file ${fileName}`,
      fit: { fileName, decouplingPct, cardiacDriftPct, fadePct: null },
    },
  ]
}
