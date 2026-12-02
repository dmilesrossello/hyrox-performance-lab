import { useMemo } from 'react'
import { useStore } from '../state/store'
import { formatDuration } from '../engine/time'
import { improvementOpportunities } from '../engine/analytics'
import { C } from '../components/chartTheme'
import { ExampleDataBanner, ExampleDataTag, FirstRunGuide } from '../components/FirstRunGuide'

const hms = (s: number) => formatDuration(s, { forceHours: true })

/** One-screen summary for an athlete: one big number, how the race is spent, and the next three moves. */
export function Overview({ goTo }: { goTo: (t: string) => void }) {
  const { data, prediction: p } = useStore()
  const r = p.realistic
  const t = r.totals
  const opps = useMemo(() => improvementOpportunities(p.plan).slice(0, 3), [p.plan])
  const target = data.profile.targetSec
  const gap = target ? t.totalSec - target : 0
  const blocks = [
    ...r.segments.map((s) => ({ key: s.key, name: s.name, sec: s.timeSec, color: s.kind === 'run' ? C.run : C.station })),
    { key: 'roxzone', name: 'Roxzone (all transitions)', sec: t.roxzoneSec, color: C.roxzone },
  ]
  const q = p.dataQuality

  return (
    <div className="stack">
      <ExampleDataBanner goTo={goTo} />

      <section className="hero-panel" aria-label="Predicted finish">
        <div className="hero-top">
          <div>
            <div className="eyebrow">{data.profile.name ? `${data.profile.name} · ` : ''}Predicted finish · {p.plan.division.name}</div>
            <div className="hero-num">{hms(t.totalSec)}</div>
            <div className="hero-sub">
              Likely between <strong>{hms(p.optimisticSec)}</strong> and <strong>{hms(p.conservativeSec)}</strong>
              <ExampleDataTag />
            </div>
          </div>
          {target ? (
            <div className={`hero-target ${gap <= 0 ? 'ok' : ''}`}>
              <span className="eyebrow">Target {hms(target)}</span>
              <strong>{gap <= 0 ? 'On track' : `${formatDuration(gap)} to find`}</strong>
              {gap > 0 && <button className="btn xs ghost" onClick={() => goTo('target')}>See how</button>}
            </div>
          ) : (
            <button className="btn ghost" onClick={() => goTo('target')}>Set a target time</button>
          )}
        </div>

        <div className="race-strip" role="img" aria-label="How the race time is spent, segment by segment">
          {blocks.map((b) => (
            <span key={b.key} style={{ flexGrow: b.sec, background: b.color }} title={`${b.name} · ${formatDuration(b.sec)}`} />
          ))}
        </div>
        <div className="strip-legend">
          <span><i style={{ background: C.run }} />Running <b>{formatDuration(t.runSec)}</b></span>
          <span><i style={{ background: C.station }} />Stations <b>{formatDuration(t.stationSec)}</b></span>
          <span><i style={{ background: C.roxzone }} />Roxzone <b>{formatDuration(t.roxzoneSec)}</b></span>
          <button className="btn link small" onClick={() => goTo('calculator')}>Segment by segment</button>
        </div>
      </section>

      <div className="moves">
        <section className="move">
          <div className="eyebrow">Biggest gain</div>
          {opps[0] && (
            <>
              <div className="move-big">{opps[0].name}</div>
              <p className="muted small">Each minute you take out here saves <b className="mono">{formatDuration(opps[0].savingPerMinuteSec)}</b> on race day, fatigue included.</p>
            </>
          )}
          {opps.length > 1 && (
            <p className="muted small">Then {opps.slice(1).map((o) => o.name).join(' and ')}.</p>
          )}
          <button className="btn xs ghost" onClick={() => goTo('analytics')}>Where to gain</button>
        </section>

        <section className="move">
          <div className="eyebrow">Prediction confidence</div>
          <div className="move-big">{q.label}</div>
          <div className="meter" aria-label={`${q.score} out of 100`}><span style={{ width: `${q.score}%` }} /></div>
          <p className="muted small">{q.notes[0] ?? 'Coverage is strong. Log races to calibrate further.'}</p>
          <button className="btn xs primary" onClick={() => goTo('testing')}>Log training</button>
        </section>

        <section className="move">
          <div className="eyebrow">Progress</div>
          <div className="move-big">{data.tests.length} {data.tests.length === 1 ? 'test' : 'tests'} logged</div>
          <p className="muted small">Every test replays the prediction for that day, so you can see the finish time move as you train.</p>
          <button className="btn xs ghost" onClick={() => goTo('progress')}>See progress</button>
        </section>
      </div>

      <FirstRunGuide goTo={goTo} />
    </div>
  )
}
