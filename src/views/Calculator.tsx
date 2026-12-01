import { useState } from 'react'
import { useStore } from '../state/store'
import { Card, Delta, NumInput, Slider, Stat, TimeInput } from '../components/ui'
import { formatDuration, formatPace } from '../engine/time'
import { DIVISIONS, DIVISION_IDS, STATION_IDS, STATION_META, type StationId } from '../engine/standards'
import { PACING_LABELS, defaultControls, fatigueLabel, type PacingStrategy, type RacePlan } from '../engine/model'
import { changeDivision, linkPlanToPrediction } from '../engine/plan'
import { evaluateRace, type RaceResult } from '../engine/race'
import { newId } from '../engine/records'
import { download, raceResultToCSV } from '../storage/export'
import { C } from '../components/chartTheme'
import { RoxzonePanel } from '../components/RoxzonePanel'

const pct = (x: number) => `${(x * 100).toFixed(1)}%`
const signed = (v: number, unit: string) => `${v > 0 ? '+' : ''}${v}${unit}`
const mult = (v: number) => `${v.toFixed(2)}x · ${fatigueLabel(v)}`

export function Calculator() {
  const { data, update, result, prediction, plan, linked, editFitness } = useStore()
  const [baseline, setBaseline] = useState<RaceResult>(() => evaluateRace(plan))
  const [saved, setSaved] = useState<string | null>(null)
  const t = result.totals

  const setPlan = (fn: (p: RacePlan) => void) => update((d) => fn(d.activePlan))

  const saveScenario = () => {
    const name = `Scenario ${String.fromCharCode(65 + (data.scenarios.length % 26))} - ${formatDuration(t.totalSec)}`
    const now = new Date().toISOString().slice(0, 10)
    update((d) => d.scenarios.push({ id: newId('scn'), name, notes: '', createdAt: now, updatedAt: now, plan: structuredClone(plan) }))
    setSaved(`Saved "${name}" to Scenarios`)
    window.setTimeout(() => setSaved(null), 2500)
  }

  const whatIf = t.totalSec - baseline.totals.totalSec

  return (
    <div className="calc">
      {/* ---------- HERO ---------- */}
      <section className="hero card">
        <div className="hero-main">
          <div className="eyebrow">Predicted finish · {plan.division.name}</div>
          <div className="hero-time">{formatDuration(t.totalSec, { forceHours: true })}</div>
          <div className="hero-whatif">
            vs baseline <Delta sec={whatIf} /> <span className="muted">({((whatIf / baseline.totals.totalSec) * 100).toFixed(2)}%)</span>
            <button className="btn ghost xs" onClick={() => setBaseline(result)} title="Use the current race as the what-if baseline">
              Set baseline
            </button>
          </div>
          <div className="split-bar" aria-label="Share of race time">
            <span style={{ width: pct(t.runShare), background: C.run }} />
            <span style={{ width: pct(t.stationShare), background: C.station }} />
            <span style={{ width: pct(t.roxzoneShare), background: C.roxzone }} />
          </div>
          <div className="split-legend small">
            <span><i style={{ background: C.run }} />Running {pct(t.runShare)}</span>
            <span><i style={{ background: C.station }} />Stations {pct(t.stationShare)}</span>
            <span><i style={{ background: C.roxzone }} />Roxzone {pct(t.roxzoneShare)}</span>
          </div>
        </div>
        <div className="hero-stats">
          <Stat label="Total running" value={formatDuration(t.runSec)} sub={<Delta sec={t.runSec - baseline.totals.runSec} />} />
          <Stat label="Total stations" value={formatDuration(t.stationSec)} sub={<Delta sec={t.stationSec - baseline.totals.stationSec} />} />
          <Stat label="Total Roxzone" value={formatDuration(t.roxzoneSec)} sub={<Delta sec={t.roxzoneSec - baseline.totals.roxzoneSec} />} />
          <Stat label="Avg running pace" value={formatPace(t.avgRunPaceSec)} />
          <Stat label="Avg station time" value={formatDuration(t.avgStationSec)} />
          <Stat
            label="Fitness inputs"
            value={linked ? 'From your tests' : 'Manual'}
            tone={linked ? 'good' : undefined}
            sub={linked ? `Data quality ${prediction.dataQuality.label}` : `Tests predict ${formatDuration(prediction.realistic.totals.totalSec, { forceHours: true })}`}
          />
        </div>
      </section>

      <LinkBanner />

      <div className="calc-grid">
        {/* ---------- CONTROL PANEL ---------- */}
        <aside className="card controls">
          <header className="card-head">
            <h2>Control panel</h2>
            <button className="btn ghost xs" onClick={() => setPlan((p) => (p.controls = defaultControls()))}>
              Reset
            </button>
          </header>

          <label className="field">
            <span>Race category</span>
            <select
              className="input"
              value={plan.division.id}
              onChange={(e) =>
                update((d) => {
                  d.activePlan = changeDivision(d.activePlan, e.target.value as typeof plan.division.id)
                  d.profile.divisionId = d.activePlan.division.id
                })
              }
            >
              {DIVISION_IDS.map((id) => (
                <option key={id} value={id}>
                  {DIVISIONS[id].name}
                </option>
              ))}
            </select>
          </label>

          <h3 className="ctl-h">Fatigue</h3>
          <Slider label="Global fatigue" value={plan.controls.globalFatigue} min={0} max={2} step={0.05} format={mult} onChange={(v) => setPlan((p) => (p.controls.globalFatigue = v))} hint="Scales all modelled fatigue. 0 = none, 1 = model default." />
          <Slider label="Running fatigue" value={plan.controls.runFatigue} min={0} max={2} step={0.05} format={mult} onChange={(v) => setPlan((p) => (p.controls.runFatigue = v))} />
          <Slider label="Station fatigue" value={plan.controls.stationFatigue} min={0} max={2} step={0.05} format={mult} onChange={(v) => setPlan((p) => (p.controls.stationFatigue = v))} />
          <Slider label="Fatigue sensitivity (you)" value={round2(plan.athlete.fatigueSensitivity)} min={0.3} max={2.5} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => editFitness((p) => (p.athlete.fatigueSensitivity = v))} hint={linked ? 'Set by your hybrid runs and benchmark workouts. Moving it switches the calculator to manual.' : 'Manual value.'} />
          <Slider label="Recovery capacity" value={round2(plan.athlete.recoveryCapacity)} min={0.5} max={2} step={0.05} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => setPlan((p) => (p.athlete.recoveryCapacity = v))} hint="Higher clears fatigue faster between segments." />
          <Slider label="Rest periods" value={plan.controls.restMultiplier} min={0} max={3} step={0.1} format={(v) => `${v.toFixed(1)}x`} onChange={(v) => setPlan((p) => (p.controls.restMultiplier = v))} />

          <label className="field">
            <span>Pacing pattern</span>
            <select className="input" value={plan.controls.pacing} onChange={(e) => setPlan((p) => (p.controls.pacing = e.target.value as PacingStrategy))}>
              {(Object.keys(PACING_LABELS) as PacingStrategy[]).map((k) => (
                <option key={k} value={k}>
                  {PACING_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          {plan.controls.pacing === 'custom' && (
            <div className="custom-pacing">
              {plan.controls.customPacingPct.map((v, i) => (
                <label key={i} className="mini-field">
                  <span>R{i + 1}</span>
                  <NumInput value={v} min={-20} max={30} step={0.5} suffix="%" label={`Run ${i + 1} pacing offset`} onChange={(n) => setPlan((p) => (p.controls.customPacingPct[i] = n ?? 0))} />
                </label>
              ))}
            </div>
          )}

          <h3 className="ctl-h">What-if adjustments</h3>
          <Slider label="Running pace" value={plan.controls.runPaceDeltaSec} min={-60} max={60} step={1} format={(v) => signed(v, ' s/km')} onChange={(v) => setPlan((p) => (p.controls.runPaceDeltaSec = v))} />
          {STATION_IDS.map((id) => (
            <Slider key={id} label={STATION_META[id].name} value={plan.controls.stationDeltaSec[id]} min={-120} max={120} step={5} format={(v) => signed(v, ' s')} onChange={(v) => setPlan((p) => (p.controls.stationDeltaSec[id] = v))} />
          ))}
          <Slider label="Roxzone (total)" value={plan.controls.roxzoneDeltaSec} min={-240} max={240} step={5} format={(v) => signed(v, ' s')} onChange={(v) => setPlan((p) => (p.controls.roxzoneDeltaSec = v))} />
          <p className="muted small">Double-click a slider to reset it. Changes compare against the baseline above.</p>
        </aside>

        {/* ---------- RACE TABLE ---------- */}
        <div className="calc-main">
          <Card
            title="Race calculator"
            subtitle="Every field is editable. Base = fresh ability; the model adds fatigue. Type a time in the Time column to override."
            actions={
              <>
                <button className="btn" onClick={saveScenario}>Save as scenario</button>
                <button className="btn ghost" onClick={() => download('hyrox-race-plan.csv', raceResultToCSV(result), 'text/csv')}>Export CSV</button>
              </>
            }
          >
            {saved && <div className="toast">{saved}</div>}
            <div className="table-wrap">
              <table className="race-table">
                <thead>
                  <tr>
                    <th>Segment</th>
                    <th title="Predicted time. Type a value to override.">Time</th>
                    <th>Pace</th>
                    <th title="Fresh ability: run pace per km or station time">Base</th>
                    <th>Fatigue effect</th>
                    <th title="Scales the modelled fatigue for this segment">Fatigue adj</th>
                    <th title="Extra manual pace deterioration (runs)">Decay</th>
                    <th>Load</th>
                    <th>Dist / reps</th>
                    <th>Breaks</th>
                    <th>Rest / break</th>
                    <th>Clock</th>
                  </tr>
                </thead>
                <tbody>
                  {result.segments.map((s) =>
                    s.kind === 'run' ? (
                      <RunRow key={s.key} i={s.index} plan={plan} seg={s} setPlan={setPlan} setFitness={editFitness} />
                    ) : (
                      <StationRow key={s.key} id={s.stationId!} plan={plan} seg={s} setPlan={setPlan} setFitness={editFitness} />
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <RoxzonePanel />

          <Card title="Set all runs" subtitle="Quickly set every run's base pace, then fine-tune individual runs above.">
            <div className="row gap">
              <TimeInput value={plan.runs[0].basePaceSec} onChange={(v) => v && editFitness((p) => p.runs.forEach((r) => (r.basePaceSec = v)))} label="Base pace for all runs" />
              <span className="muted small">per km · clears no overrides</span>
              <button className="btn ghost xs" onClick={() => setPlan((p) => { p.runs.forEach((r) => (r.overrideSec = null)); for (const id of STATION_IDS) p.stations[id].overrideSec = null })}>
                Clear all overrides
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function round2(v: number) {
  return Math.round(v * 100) / 100
}

function FatigueCell({ pctV, sec, overridden }: { pctV: number; sec: number; overridden: boolean }) {
  if (overridden) return <span className="muted">override</span>
  return (
    <span className="fatigue-cell">
      <span className="fbar" style={{ width: `${Math.min(100, pctV * 3)}%` }} />
      <span>+{pctV.toFixed(1)}% · {formatDuration(sec)}</span>
    </span>
  )
}

type SetFn = (fn: (p: RacePlan) => void) => void

function RunRow({ i, plan, seg, setPlan, setFitness }: { i: number; plan: RacePlan; seg: RaceResult['segments'][number]; setPlan: SetFn; setFitness: SetFn }) {
  const { prediction, linked } = useStore()
  const run = plan.runs[i]
  return (
    <tr className="run-row">
      <td className="seg-name"><i className="dot" style={{ background: C.run }} />{seg.name}<div className="muted small seg-sub">1 km</div></td>
      <td>
        <OverrideTime value={seg.timeSec} overridden={seg.overridden} label={`Run ${i + 1} time`} onSet={(v) => setPlan((p) => (p.runs[i].overrideSec = v))} />
      </td>
      <td className="mono">{formatDuration(seg.paceSecPerKm!)}</td>
      <td>
        <TimeInput value={run.basePaceSec} label={`Run ${i + 1} base pace`} min={60} onChange={(v) => v && setFitness((p) => (p.runs[i].basePaceSec = v))} />
        {linked && <SourceChip kind={prediction.running.estimates.length ? 'test' : 'manual'} text={prediction.running.estimates.length ? runSourceText(prediction, i) : 'no run test'} />}
      </td>
      <td><FatigueCell pctV={seg.fatiguePct} sec={seg.fatigueSec} overridden={seg.overridden} /></td>
      <td><NumInput value={run.fatigueAdjPct} min={-100} max={300} step={5} suffix="%" label={`Run ${i + 1} fatigue adjustment`} onChange={(v) => setPlan((p) => (p.runs[i].fatigueAdjPct = v ?? 0))} /></td>
      <td><NumInput value={run.decayPct} min={-20} max={50} step={0.5} suffix="%" label={`Run ${i + 1} pace deterioration`} onChange={(v) => setPlan((p) => (p.runs[i].decayPct = v ?? 0))} /></td>
      <td className="na" />
      <td className="na" />
      <td className="na" />
      <td className="na" />
      <td className="mono muted">{formatDuration(seg.clockSec)}</td>
    </tr>
  )
}

function StationRow({ id, plan, seg, setPlan, setFitness }: { id: StationId; plan: RacePlan; seg: RaceResult['segments'][number]; setPlan: SetFn; setFitness: SetFn }) {
  const { prediction, linked } = useStore()
  const src = prediction.stations[id]
  const st = plan.stations[id]
  const std = plan.division.stations[id]
  return (
    <tr className="station-row">
      <td className="seg-name">
        <i className="dot" style={{ background: C.station }} />
        {seg.name}
        <div className="muted small seg-sub">{std.loadLabel}</div>
      </td>
      <td><OverrideTime value={seg.timeSec} overridden={seg.overridden} label={`${seg.name} time`} onSet={(v) => setPlan((p) => (p.stations[id].overrideSec = v))} /></td>
      <td />
      <td>
        <TimeInput value={st.baseSec} label={`${seg.name} base time`} min={1} onChange={(v) => v && setFitness((p) => (p.stations[id].baseSec = v))} />
        {linked && <SourceChip kind={src.source} text={src.source === 'test' ? `test ${shortDate(src.testDate)}` : src.source === 'simulation' ? `benchmark wkt ${shortDate(src.testDate)}` : 'no test: estimate'} />}
      </td>
      <td>
        <FatigueCell pctV={seg.fatiguePct} sec={seg.fatigueSec} overridden={seg.overridden} />
        {seg.restSec > 0 && <div className="muted small">rest {formatDuration(seg.restSec)}</div>}
      </td>
      <td><NumInput value={st.fatigueAdjPct} min={-100} max={300} step={5} suffix="%" label={`${seg.name} fatigue adjustment`} onChange={(v) => setPlan((p) => (p.stations[id].fatigueAdjPct = v ?? 0))} /></td>
      <td className="na" />
      <td>{std.loadKg != null ? <NumInput value={st.loadKg} min={1} max={500} step={1} suffix="kg" label={`${seg.name} load`} onChange={(v) => setPlan((p) => (p.stations[id].loadKg = v ?? std.loadKg))} /> : <span className="muted small">n/a</span>}</td>
      <td><NumInput value={st.quantity} min={1} max={5000} step={std.unit === 'reps' ? 5 : 10} suffix={std.unit} label={`${seg.name} distance or reps`} onChange={(v) => setPlan((p) => (p.stations[id].quantity = v ?? std.quantity))} /></td>
      <td><NumInput value={st.breaks} min={0} max={50} step={1} label={`${seg.name} breaks`} onChange={(v) => setPlan((p) => (p.stations[id].breaks = v ?? 0))} /></td>
      <td><NumInput value={st.restPerBreakSec} min={0} max={300} step={1} suffix="s" label={`${seg.name} rest per break`} onChange={(v) => setPlan((p) => (p.stations[id].restPerBreakSec = v ?? 0))} /></td>
      <td className="mono muted">{formatDuration(seg.clockSec)}</td>
    </tr>
  )
}

function OverrideTime({ value, overridden, onSet, label }: { value: number; overridden: boolean; onSet: (v: number | null) => void; label: string }) {
  return (
    <span className={`override ${overridden ? 'on' : ''}`}>
      <TimeInput value={Math.round(value)} min={1} label={label} onChange={(v) => v != null && Math.abs(v - Math.round(value)) >= 1 && onSet(v)} />
      {overridden && (
        <button className="btn xs ghost" title="Remove manual override" onClick={() => onSet(null)}>
          ×
        </button>
      )}
    </span>
  )
}

function shortDate(d?: string) {
  return d ? d.slice(5).replace('-', '/') : ''
}

function runSourceText(p: ReturnType<typeof useStore>['prediction'], i: number): string {
  const f = p.plan.athlete.runTransitionFactor[i] * p.plan.athlete.fatigueSensitivity
  const base = p.running.riegelFitted ? 'time trials' : p.running.estimates.length > 1 ? 'tests' : 'run test'
  return i > 0 && Math.abs(f - 1) > 0.03 ? `${base} · fatigue ${f.toFixed(2)}x` : base
}

function SourceChip({ kind, text }: { kind: 'test' | 'simulation' | 'manual'; text: string }) {
  return <div className={`src-chip ${kind}`}>{text}</div>
}

function LinkBanner() {
  const { data, update, linked, prediction, result } = useStore()
  const tested = STATION_IDS.filter((id) => prediction.stations[id].source !== 'manual').length
  const nRun = data.tests.filter((t) => t.category === 'run_tt' || t.category === 'intervals').length
  const nHybrid = prediction.hybrid.length + (prediction.simulation ? 1 : 0)
  if (linked) {
    return (
      <div className="link-banner on">
        <div>
          <strong>Linked to your tests.</strong> Base paces, station times and your fatigue profile come from the Testing tab and update as soon as you log a test.{' '}
          <span className="muted">
            Using {nRun} running test{nRun === 1 ? '' : 's'}, {tested}/8 stations tested, {nHybrid} hybrid / benchmark result{nHybrid === 1 ? '' : 's'}, {data.races.length} race{data.races.length === 1 ? '' : 's'}.
            Your sliders, overrides, breaks and Roxzone stay yours. Editing a base value switches to manual.
          </span>
        </div>
        <a className="btn xs" href="#testing">Add tests</a>
      </div>
    )
  }
  const diff = result.totals.totalSec - evaluateRace(linkPlanToPrediction(data.activePlan, prediction.plan)).totals.totalSec
  return (
    <div className="link-banner off">
      <div>
        <strong>Manual fitness inputs.</strong> The calculator is not following your tests. With your latest tests the same race would be{' '}
        <Delta sec={-diff} /> {diff > 0 ? 'faster' : diff < 0 ? 'slower' : ''}.
      </div>
      <button className="btn xs primary" onClick={() => update((d) => (d.settings.linkCalculator = true))}>Link to my tests</button>
    </div>
  )
}
