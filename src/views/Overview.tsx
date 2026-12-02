import { useMemo } from 'react'
import { useStore } from '../state/store'
import { Badge, Card, Stat } from '../components/ui'
import { formatDuration, formatPace } from '../engine/time'
import { improvementOpportunities } from '../engine/analytics'
import { STATION_META } from '../engine/standards'
import { testLabel } from '../engine/records'
import { C } from '../components/chartTheme'
import { AthleteProgress } from '../components/ProgressPanel'
import { ExampleDataBanner, FirstRunGuide } from '../components/FirstRunGuide'

/** One-screen summary for an athlete: the finish time, where it goes, and what to do next. */
export function Overview({ goTo }: { goTo: (t: string) => void }) {
  const { data, prediction: p } = useStore()
  const r = p.realistic
  const t = r.totals
  const opps = useMemo(() => improvementOpportunities(p.plan).slice(0, 3), [p.plan])
  const max = Math.max(...r.segments.map((s) => s.timeSec))
  const recent = [...data.tests].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
  const target = data.profile.targetSec

  return (
    <div className="stack">
      <FirstRunGuide goTo={goTo} />
      <ExampleDataBanner goTo={goTo} />
      <div className="kpis">
        <Stat label="Predicted finish" value={formatDuration(t.totalSec, { forceHours: true })} sub={`${formatDuration(p.optimisticSec, { forceHours: true })} to ${formatDuration(p.conservativeSec, { forceHours: true })} likely`} />
        <Stat label="Running" value={formatDuration(t.runSec)} sub={`${formatPace(t.avgRunPaceSec)} average`} />
        <Stat label="Stations" value={formatDuration(t.stationSec)} sub={`${Math.round(t.stationShare * 100)}% of the race`} />
        <Stat label="Roxzone" value={formatDuration(t.roxzoneSec)} sub={`${Math.round(t.roxzoneShare * 100)}% of the race`} />
        {target ? (
          <Stat label="Target" value={formatDuration(target, { forceHours: true })} sub={t.totalSec <= target ? 'On track' : `${formatDuration(t.totalSec - target)} to find`} tone={t.totalSec <= target ? 'good' : undefined} />
        ) : (
          <Stat label="Data confidence" value={p.dataQuality.label} sub={`${p.dataQuality.score}/100 from ${data.tests.length} tests`} />
        )}
      </div>

      <AthleteProgress />

      <div className="grid-2">
        <Card title="Where the time goes" subtitle="Solid = fresh ability, faded = time lost to fatigue.">
          <div className="bars">
            {r.segments.map((s) => {
              const col = s.kind === 'run' ? C.run : C.station
              return (
                <div className="bar-row" key={s.key}>
                  <span className="name">{s.name}</span>
                  <span className="track" style={{ display: 'flex' }}>
                    <span className="fill" style={{ width: `${((s.timeSec - s.fatigueSec) / max) * 100}%`, background: col, borderRadius: '4px 0 0 4px' }} />
                    <span className="fill fat" style={{ width: `${(s.fatigueSec / max) * 100}%`, background: col, borderRadius: '0 4px 4px 0' }} />
                  </span>
                  <span className="val">{formatDuration(s.timeSec)}</span>
                </div>
              )
            })}
          </div>
        </Card>

        <div className="stack">
          <Card title="Biggest gains" subtitle="Race time saved per minute you take out of each area, including less fatigue later.">
            <div>
              {opps.map((o, i) => (
                <div className="list-row" key={o.key}>
                  <span><span className="muted mono">{i + 1}</span>&nbsp;&nbsp;{o.name}</span>
                  <span className="mono">-{formatDuration(o.savingPerMinuteSec)}</span>
                </div>
              ))}
            </div>
            <button className="btn xs ghost" onClick={() => goTo('target')}>Plan a target time</button>
          </Card>

          <Card title="Make the prediction sharper" actions={<Badge tone={p.dataQuality.score >= 50 ? 'good' : 'warn'}>{p.dataQuality.label}</Badge>}>
            <ul className="plain small">
              {p.dataQuality.notes.slice(0, 3).map((n, i) => <li key={i} className="muted">{n}</li>)}
              {!p.dataQuality.notes.length && <li className="muted">Coverage is strong. Log races to calibrate further.</li>}
            </ul>
            <div className="row gap wrap">
              <button className="btn xs primary" onClick={() => goTo('testing')}>Log a test</button>
              <button className="btn xs ghost" onClick={() => goTo('prediction')}>How it's calculated</button>
            </div>
          </Card>

          <Card title="Recent tests">
            <div>
              {recent.map((x) => (
                <div className="list-row" key={x.id}>
                  <span>{testLabel(x, (id) => STATION_META[id].name)}{x.fit && <span className="muted small"> · watch</span>}</span>
                  <span className="muted small mono">{x.date}</span>
                </div>
              ))}
              {!recent.length && <p className="muted small">No tests yet.</p>}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
