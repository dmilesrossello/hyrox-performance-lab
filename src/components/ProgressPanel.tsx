import { useEffect, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { predictionBase, useStore } from '../state/store'
import { Card } from './ui'
import { C, axisProps, tooltipStyle } from './chartTheme'
import { replayProgress, replayTeamProgress, summariseProgress, testTrends, type ProgressPoint, type TestTrend } from '../engine/progress'
import type { TestRecord } from '../engine/records'
import { STATION_META } from '../engine/standards'
import { formatDuration } from '../engine/time'

const stationName = (id: keyof typeof STATION_META) => STATION_META[id].name
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const fmtTime = (s: number) => formatDuration(s, { forceHours: true })

/** Replays take a fraction of a second, so they run after the page has painted and are cached per input. */
const cache = new Map<string, ProgressPoint[]>()
function useReplay(key: string, run: () => ProgressPoint[]): ProgressPoint[] | null {
  const [, setDone] = useState('')
  useEffect(() => {
    if (cache.has(key)) return
    const t = window.setTimeout(() => {
      if (cache.size > 20) cache.clear()
      cache.set(key, run())
      setDone(key)
    }, 30)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return cache.get(key) ?? null
}

/** Progress for the active athlete (shown on the Progress page). */
export function AthleteProgress() {
  const { data } = useStore()
  const base = predictionBase(data)
  const key = JSON.stringify(['a', data.tests, data.races, data.manual, data.activePlan.division, data.activePlan.model, data.settings.useCalibration])
  const pts = useReplay(key, () => replayProgress({ base, tests: data.tests, races: data.races, useCalibration: data.settings.useCalibration }))
  return <div id="progress"><ProgressPanel points={pts} targetSec={data.profile.targetSec} tests={data.tests} /></div>
}

/** Progress for the doubles team (shown on the team page): both partners replayed to the same days. */
export function TeamProgress() {
  const { workspace } = useStore()
  const [a, b] = workspace.team.memberIds.map((id) => workspace.athletes.find((x) => x.id === id)!)
  const input = (e: typeof a) => ({ name: e.data.profile.name || e.id, base: predictionBase(e.data), tests: e.data.tests, races: e.data.races, useCalibration: e.data.settings.useCalibration })
  const pick = (e: typeof a) => [e.data.tests, e.data.races, e.data.manual, e.data.activePlan.division, e.data.activePlan.model, e.data.settings.useCalibration]
  const key = JSON.stringify(['t', workspace.team, pick(a), pick(b), a.data.activePlan.roxzone])
  const pts = useReplay(key, () => replayTeamProgress(input(a), input(b), workspace.team, a.data.activePlan.roxzone))
  return <ProgressPanel points={pts} targetSec={workspace.team.targetSec} tests={null} team />
}

function ProgressPanel({ points, targetSec, tests, team = false }: { points: ProgressPoint[] | null; targetSec: number | null; tests: TestRecord[] | null; team?: boolean }) {
  const s = points ? summariseProgress(points) : null
  const trends = tests ? testTrends(tests, stationName) : []
  const subtitle = team
    ? 'Team finish replayed on each day either of you logged a test, using only what was known that day. Higher on the chart = faster.'
    : 'Predicted finish replayed on each day you logged a test or race, using only what was known that day. Higher on the chart = faster.'

  return (
    <Card
      title="Progress"
      subtitle={subtitle}
      actions={s ? <span className="prog-head"><span className="mono">{fmtTime(s.firstSec)} → {fmtTime(s.latestSec)}</span> <Change sec={s.changeSec} /> <span className="muted small">since {fmtDay(s.firstDate)}</span></span> : undefined}
    >
      {!points ? (
        <div className="prog-chart prog-wait muted small">Replaying your history…</div>
      ) : !s ? (
        <p className="muted small">Log tests on two or more different days to see how your predicted finish moves. Each new test adds a point.</p>
      ) : (
        <div className="prog-chart">
          <ResponsiveContainer>
            <ComposedChart data={points.map((p) => ({ ...p, band: [p.optimisticSec, p.conservativeSec] }))} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="date" {...axisProps} tickFormatter={fmtDay} minTickGap={24} />
              <YAxis {...axisProps} tickFormatter={(v) => fmtTime(Number(v))} domain={['auto', 'auto']} width={58} reversed />
              <Tooltip
                {...tooltipStyle}
                labelFormatter={(d) => fmtDay(String(d))}
                formatter={(v, n) => (Array.isArray(v) ? [`${fmtTime(Number(v[0]))} to ${fmtTime(Number(v[1]))}`, n] : [fmtTime(Number(v)), n])}
              />
              <Area isAnimationActive={false} dataKey="band" name="Likely range" stroke="none" fill={C.accent} fillOpacity={0.12} />
              {targetSec ? <ReferenceLine y={targetSec} stroke={C.good} strokeDasharray="4 4" label={{ value: `Target ${fmtTime(targetSec)}`, fill: C.axis, fontSize: 11, position: 'insideTopRight' }} /> : null}
              <Line isAnimationActive={false} type="monotone" dataKey="realisticSec" name="Predicted" stroke={C.accent} strokeWidth={2} dot={{ r: 4, fill: C.accent, stroke: C.surface, strokeWidth: 2 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      {trends.length > 0 && (
        <div className="prog-trends">
          {trends.map((t) => <TrendTile key={t.key} t={t} />)}
        </div>
      )}
    </Card>
  )
}

function Change({ sec }: { sec: number }) {
  const r = Math.round(sec)
  if (r === 0) return <span className="delta">no change</span>
  return <span className={`delta ${r < 0 ? 'good' : 'bad'}`}>{r < 0 ? '▼ ' : '▲ '}{formatDuration(Math.abs(r))} {r < 0 ? 'faster' : 'slower'}</span>
}

/** One test kind: latest result, change since the first, and a sparkline (lower = faster = up). */
function TrendTile({ t }: { t: TestTrend }) {
  const w = 96
  const h = 28
  const secs = t.points.map((p) => p.sec)
  const lo = Math.min(...secs)
  const hi = Math.max(...secs)
  const y = (v: number) => (hi === lo ? h / 2 : 3 + ((v - lo) / (hi - lo)) * (h - 6))
  const x = (i: number) => 3 + (i / (secs.length - 1)) * (w - 6)
  const d = secs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const pct = t.changePct * 100
  const good = pct < 0
  return (
    <div className="prog-tile" title={`${t.points.length} results, ${t.points[0].date} to ${t.latestDate}`}>
      <div className="prog-tile-top">
        <span className="stat-label">{t.label}</span>
        <span className={`delta ${Math.abs(pct) < 0.05 ? '' : good ? 'good' : 'bad'}`}>{good ? '▼' : pct > 0 ? '▲' : ''} {Math.abs(pct).toFixed(1)}%</span>
      </div>
      <div className="prog-tile-body">
        <span className="mono strong">{formatDuration(t.latestSec)}</span>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
          <path d={d} fill="none" stroke={C.run} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(secs.length - 1)} cy={y(secs[secs.length - 1])} r={3} fill={C.run} />
        </svg>
      </div>
      <div className="stat-sub">{t.points.length} results since {fmtDay(t.points[0].date)}</div>
    </div>
  )
}
