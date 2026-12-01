import { useState } from 'react'
import { useStore } from '../state/store'
import { Badge, Card, Info, Stat, TimeInput } from '../components/ui'
import { formatDuration, formatPace } from '../engine/time'
import { STATION_IDS, STATION_META } from '../engine/standards'
import { newId } from '../engine/records'

export function Prediction({ goTo }: { goTo: (tab: string) => void }) {
  const { data, update, prediction: p } = useStore()
  const [msg, setMsg] = useState<string | null>(null)
  const flash = (m: string) => {
    setMsg(m)
    window.setTimeout(() => setMsg(null), 2500)
  }
  const r = p.realistic
  const now = new Date().toISOString().slice(0, 10)

  return (
    <div className="stack">
      <section className="card pred-hero">
        <div className="pred-three">
          <Stat label="Optimistic (P10)" value={formatDuration(p.optimisticSec, { forceHours: true })} tone="good" sub="1 in 10 model runs is faster" />
          <Stat label="Realistic" value={formatDuration(r.totals.totalSec, { forceHours: true })} tone="accent" sub={`${data.activePlan.division.name} · estimated finish`} />
          <Stat label="Conservative (P90)" value={formatDuration(p.conservativeSec, { forceHours: true })} tone="bad" sub="1 in 10 model runs is slower" />
        </div>
        <RangeBar p={p.percentiles} realistic={r.totals.totalSec} />
        <div className="row gap wrap">
          <Badge tone={p.dataQuality.score >= 50 ? 'good' : 'warn'}>Data quality: {p.dataQuality.label} ({p.dataQuality.score}/100)</Badge>
          <span className="muted small">80% range {formatDuration(p.percentiles.p10, { forceHours: true })} to {formatDuration(p.percentiles.p90, { forceHours: true })}. This is model uncertainty from your inputs, not a validated statistical confidence interval.</span>
        </div>
        <div className="row gap wrap">
          {data.settings.linkCalculator ? <span className="badge good">Race calculator is linked to these results</span> : <button className="btn primary" onClick={() => { update((d) => (d.settings.linkCalculator = true)); flash('Calculator linked to your tests'); goTo('calculator') }}>Link race calculator to my tests</button>}
          <button
            className="btn"
            onClick={() => {
              update((d) =>
                d.predictions.push({
                  id: newId('pred'), date: now, label: `Prediction ${now}`, divisionId: d.activePlan.division.id,
                  realisticSec: r.totals.totalSec, optimisticSec: p.optimisticSec, conservativeSec: p.conservativeSec,
                  runSec: r.totals.runSec, stationSec: r.totals.stationSec, roxzoneSec: r.totals.roxzoneSec,
                }),
              )
              flash('Prediction saved to history')
            }}
          >
            Save to history
          </button>
          <button className="btn" onClick={() => { update((d) => d.scenarios.push({ id: newId('scn'), name: `Predicted ${now}`, notes: 'From the prediction engine', createdAt: now, updatedAt: now, plan: structuredClone(p.plan) })); flash('Saved as a scenario') }}>Save as scenario</button>
          <label className="row gap small">
            <input type="checkbox" checked={data.settings.useCalibration} onChange={(e) => update((d) => (d.settings.useCalibration = e.target.checked))} />
            Calibrate with logged races
          </label>
          {msg && <span className="toast inline">{msg}</span>}
        </div>
      </section>

      <div className="grid-2">
        <Card title="Segment breakdown" subtitle="Realistic time with the P10-P90 range for each segment.">
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Segment</th><th>Realistic</th><th>Range</th><th>Fatigue</th></tr></thead>
              <tbody>
                {r.segments.map((s) => (
                  <tr key={s.key}>
                    <td><i className={`dot ${s.kind}`} />{s.name}</td>
                    <td className="mono">{formatDuration(s.timeSec)}{s.kind === 'run' && <span className="muted small"> {formatPace(s.paceSecPerKm!)}</span>}</td>
                    <td className="mono muted">{formatDuration(p.segmentRanges[s.key].p10)} to {formatDuration(p.segmentRanges[s.key].p90)}</td>
                    <td className="mono">+{s.fatiguePct.toFixed(1)}%</td>
                  </tr>
                ))}
                <tr><td><i className="dot roxzone" />Roxzone</td><td className="mono">{formatDuration(r.totals.roxzoneSec)}</td><td /><td /></tr>
                <tr className="total-row"><td>Total</td><td className="mono">{formatDuration(r.totals.totalSec, { forceHours: true })}</td><td /><td /></tr>
              </tbody>
            </table>
          </div>
        </Card>

        <div className="stack">
          <Card title="How this was calculated">
            <details className="more">
            <summary>Show the five steps</summary>
            <h3 className="sub-h">1. Fresh running pace: {formatPace(p.running.freshPaceSec)}</h3>
            {p.running.estimates.length ? (
              <ul className="plain small">
                {p.running.estimates.map((e, i) => <li key={i}>{e.source}: {formatPace(e.paceSec)} (weight {e.weight})</li>)}
              </ul>
            ) : (
              <p className="small muted">No running tests: using your manual estimate below.</p>
            )}
            <p className="small muted">
              Tests are converted to the pace you could hold for {data.activePlan.model.runReferenceDistanceKm} km (Riegel power law), not copied one-to-one: HYROX running is 8 x 1 km inside a 60-120 minute effort. Riegel exponent {p.running.riegelExponent.toFixed(3)} {p.running.riegelFitted ? '(fitted to your tests)' : '(default 1.06)'}.
            </p>

            <h3 className="sub-h">2. Aerobic endurance factor: {p.running.enduranceFactor.toFixed(2)}x</h3>
            <p className="small muted">
              Scales how fast systemic fatigue builds. {p.running.intervalDecayPct != null ? `Interval fade ${p.running.intervalDecayPct.toFixed(1)}%. ` : ''}{p.running.decouplingPct != null ? `Watch-file decoupling ${p.running.decouplingPct.toFixed(1)}%. ` : ''}Derived from your Riegel exponent{p.running.intervalDecayPct != null ? ' and interval fade' : ''}; 1.00 = model default.
            </p>

            <h3 className="sub-h">3. Station base times</h3>
            <ul className="plain small">
              {STATION_IDS.map((id) => (
                <li key={id}>
                  {STATION_META[id].name}: <span className="mono">{formatDuration(p.stations[id].baseSec)}</span>{' '}
                  {p.stations[id].source === 'test' ? <Badge tone="good">test {p.stations[id].testDate}</Badge> : p.stations[id].source === 'simulation' ? <Badge tone="sci">benchmark workout {p.stations[id].testDate}</Badge> : <Badge tone="warn">manual estimate</Badge>} <span className="muted">{p.stations[id].note}</span>
                </li>
              ))}
            </ul>

            <h3 className="sub-h">4. Personal fatigue (hybrid runs)</h3>
            {p.hybrid.length ? (
              <ul className="plain small">
                {p.hybrid.map((h) => (
                  <li key={h.afterStationId}>
                    Run after {STATION_META[h.afterStationId].name}: you slowed {h.observedPct.toFixed(1)}%, model expected {h.predictedPct.toFixed(1)}% → factor {h.factor.toFixed(2)}x
                  </li>
                ))}
                <li>Overall fatigue sensitivity: {p.plan.athlete.fatigueSensitivity.toFixed(2)}x (shrunk toward 1 while data is sparse)</li>
              </ul>
            ) : (
              <p className="small muted">No hybrid runs logged: fatigue uses the default model.</p>
            )}

            <h3 className="sub-h">4b. Benchmark workout</h3>
            {p.simulation ? (
              <ul className="plain small">
                <li>{p.simulation.stages}-stage workout on {p.simulation.date}.{p.simulation.stationsInferred.length ? ` Inferred fresh base times for ${p.simulation.stationsInferred.map((id) => STATION_META[id].name).join(', ')} by removing the fatigue expected at that race position.` : ''}</li>
                {p.simulation.runs.map((x) => (
                  <li key={x.runIndex}>Run {x.runIndex + 1}: {x.observedPct.toFixed(1)}% slower than fresh, model expected {x.predictedPct.toFixed(1)}% → factor {x.factor.toFixed(2)}x</li>
                ))}
              </ul>
            ) : (
              <p className="small muted">None logged. A 5-stage benchmark workout is the most efficient way to personalise the fatigue model.</p>
            )}

            <h3 className="sub-h">5. Race calibration</h3>
            {p.calibration.applied ? (
              <ul className="plain small">
                <li>Running x{p.calibration.runFactor.toFixed(3)} · Stations x{p.calibration.stationFactor.toFixed(3)} · Roxzone x{p.calibration.roxzoneFactor.toFixed(3)} · Fatigue x{p.calibration.fatigueFactor.toFixed(3)}</li>
                {p.calibration.notes.map((n, i) => <li key={i} className="muted">{n}</li>)}
              </ul>
            ) : (
              <p className="small muted">{p.calibration.notes.join(' ')}</p>
            )}
            </details>
          </Card>

          <Card title="Improve the prediction">
            <ul className="plain small">
              {p.dataQuality.notes.map((n, i) => <li key={i}>• {n}</li>)}
              {!p.dataQuality.notes.length && <li>Your data coverage is strong. Keep logging races to tighten calibration.</li>}
            </ul>
            <button className="btn xs" onClick={() => goTo('testing')}>Go to testing</button>
          </Card>

          <Card title="Manual estimates" subtitle="Used only where you have no test. They are your own guesses, not benchmarks.">
            <details className="more">
            <summary>Edit estimates</summary>
            <div className="form-grid" style={{ marginTop: 10 }}>
              <label className="field"><span>Fresh run pace (/km)</span><TimeInput value={data.manual.runPaceSec} min={120} onChange={(v) => v && update((d) => (d.manual.runPaceSec = v))} /></label>
              {STATION_IDS.map((id) => (
                <label key={id} className="field"><span>{STATION_META[id].name}</span><TimeInput value={data.manual.stationBases[id]} min={1} onChange={(v) => v && update((d) => (d.manual.stationBases[id] = v))} /></label>
              ))}
              <p className="small muted">Roxzone comes from the venue set in the race calculator.</p>
            </div>
            </details>
          </Card>
        </div>
      </div>
      <Info>
        While the race calculator is linked, every test you log flows straight into it: fitness values come from here, and your race settings (sliders, breaks, overrides, Roxzone) stay as you set them.
      </Info>
    </div>
  )
}

function RangeBar({ p, realistic }: { p: { p5: number; p10: number; p25: number; p50: number; p75: number; p90: number; p95: number }; realistic: number }) {
  const lo = p.p5 - 60
  const hi = p.p95 + 60
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`
  return (
    <div className="range-bar" aria-label="Prediction distribution">
      <div className="rb-track" />
      <div className="rb-outer" style={{ left: x(p.p10), width: `calc(${x(p.p90)} - ${x(p.p10)})` }} />
      <div className="rb-inner" style={{ left: x(p.p25), width: `calc(${x(p.p75)} - ${x(p.p25)})` }} />
      <div className="rb-mark" style={{ left: x(realistic) }} />
      <span className="rb-lab" style={{ left: x(p.p10) }}>{formatDuration(p.p10, { forceHours: true })}</span>
      <span className="rb-lab" style={{ left: x(p.p90) }}>{formatDuration(p.p90, { forceHours: true })}</span>
    </div>
  )
}
