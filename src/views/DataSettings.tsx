import { useRef, useState } from 'react'
import { useStore } from '../state/store'
import { Card, Info, NumInput } from '../components/ui'
import { download, fromJSON, predictionsToCSV, racesToCSV, testsToCSV, toJSON } from '../storage/export'
import { defaultData } from '../storage/schema'
import { DIVISIONS, DIVISION_IDS, STATION_META } from '../engine/standards'
import { DEFAULT_MODEL, type FatigueDim, type SegmentType } from '../engine/model'
import { formatDuration } from '../engine/time'

const SEG_TYPES: SegmentType[] = ['run', 'skierg', 'sledPush', 'sledPull', 'burpeeBroadJump', 'row', 'farmersCarry', 'sandbagLunges', 'wallBalls']
const DIMS: FatigueDim[] = ['legs', 'grip', 'systemic']
const segName = (s: SegmentType) => (s === 'run' ? 'Run' : STATION_META[s].name)

export function DataSettings() {
  const { data, update, replace } = useStore()
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const model = data.activePlan.model

  return (
    <div className="stack">
      <div className="grid-2">
        <Card title="Athlete profile">
          <div className="form-grid">
            <label className="field"><span>Name</span><input className="input" value={data.profile.name} onChange={(e) => update((d) => (d.profile.name = e.target.value))} /></label>
            <label className="field">
              <span>Sex</span>
              <select className="input" value={data.profile.sex} onChange={(e) => update((d) => (d.profile.sex = e.target.value as typeof d.profile.sex))}>
                <option value="male">Male</option><option value="female">Female</option><option value="other">Other / prefer not to say</option>
              </select>
            </label>
            <label className="field"><span>Birth year</span><NumInput value={data.profile.birthYear} allowEmpty min={1920} max={2020} onChange={(v) => update((d) => (d.profile.birthYear = v))} /></label>
            <label className="field"><span>Body mass (kg)</span><NumInput value={data.profile.bodyMassKg} allowEmpty min={30} max={250} onChange={(v) => update((d) => (d.profile.bodyMassKg = v))} /></label>
            <label className="field">
              <span>Default division</span>
              <select className="input" value={data.profile.divisionId} onChange={(e) => update((d) => (d.profile.divisionId = e.target.value as typeof d.profile.divisionId))}>
                {DIVISION_IDS.map((id) => <option key={id} value={id}>{DIVISIONS[id].name}</option>)}
              </select>
            </label>
            <label className="field"><span>Target</span><input className="input" readOnly value={data.profile.targetSec ? formatDuration(data.profile.targetSec, { forceHours: true }) : ''} title="Set in the Target tab" /></label>
          </div>
        </Card>

        <Card title="Your data" subtitle="Stored only in this browser (localStorage). Export regularly to keep a backup or move devices.">
          <div className="row gap wrap">
            <button className="btn primary" onClick={() => download(`hyrox-lab-backup-${new Date().toISOString().slice(0, 10)}.json`, toJSON(data), 'application/json')}>Export everything (JSON)</button>
            <button className="btn" onClick={() => file.current?.click()}>Import backup (JSON)</button>
            <input ref={file} type="file" accept=".json,application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                const d = fromJSON(await f.text())
                if (window.confirm('Replace all current data with this backup?')) { replace(d); setMsg('Backup imported.') }
              } catch (err) { setMsg((err as Error).message) }
              e.target.value = ''
            }} />
          </div>
          <div className="row gap wrap">
            <button className="btn ghost" onClick={() => download('hyrox-tests.csv', testsToCSV(data.tests), 'text/csv')}>Tests CSV</button>
            <button className="btn ghost" onClick={() => download('hyrox-races.csv', racesToCSV(data.races), 'text/csv')}>Races CSV</button>
            <button className="btn ghost" onClick={() => download('hyrox-predictions.csv', predictionsToCSV(data.predictions), 'text/csv')}>Prediction history CSV</button>
          </div>
          {data.predictions.length > 0 && (
            <>
              <h3 className="sub-h">Saved predictions</h3>
              <ul className="plain small">
                {[...data.predictions].reverse().map((p) => (
                  <li key={p.id} className="row gap">
                    <span className="mono">{p.date}</span> {formatDuration(p.realisticSec, { forceHours: true })} <span className="muted">({formatDuration(p.optimisticSec, { forceHours: true })} to {formatDuration(p.conservativeSec, { forceHours: true })})</span>
                    <button className="btn xs ghost danger" onClick={() => update((d) => (d.predictions = d.predictions.filter((x) => x.id !== p.id)))}>Delete</button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button className="btn ghost danger" onClick={() => window.confirm('Erase ALL data and start again with the example? Export first if you want a backup.') && replace(defaultData())}>Reset all data</button>
          {msg && <p className="small">{msg}</p>}
        </Card>
      </div>

      <Card
        title="Model assumptions"
        subtitle="Every coefficient the fatigue model uses. Defaults are hand-tuned assumptions, not fitted research values: change them if your own data says otherwise."
        actions={<button className="btn ghost xs" onClick={() => update((d) => (d.activePlan.model = structuredClone(DEFAULT_MODEL)))}>Restore defaults</button>}
      >
        <Info>Applies to the race calculator plan. The prediction engine uses the same values. Load = fatigue added per working minute; susceptibility = % slowdown per unit of fatigue; retention = share of fatigue carried into the next segment.</Info>
        <div className="table-wrap">
          <table className="data-table compact">
            <thead>
              <tr><th>Segment</th>{DIMS.map((d) => <th key={'l' + d}>Load · {d}</th>)}{DIMS.map((d) => <th key={'s' + d}>Suscept. · {d}</th>)}</tr>
            </thead>
            <tbody>
              {SEG_TYPES.map((s) => (
                <tr key={s}>
                  <td>{segName(s)}</td>
                  {DIMS.map((d) => <td key={'l' + d}><NumInput value={model.load[s][d]} min={0} max={10} step={0.05} label={`${segName(s)} ${d} load`} onChange={(v) => update((x) => (x.activePlan.model.load[s][d] = v ?? 0))} /></td>)}
                  {DIMS.map((d) => <td key={'s' + d}><NumInput value={model.susceptibility[s][d]} min={0} max={10} step={0.05} label={`${segName(s)} ${d} susceptibility`} onChange={(v) => update((x) => (x.activePlan.model.susceptibility[s][d] = v ?? 0))} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="form-grid">
          {DIMS.map((d) => (
            <label key={d} className="field"><span>Retention · {d}</span><NumInput value={model.retention[d]} min={0} max={0.99} step={0.01} onChange={(v) => update((x) => (x.activePlan.model.retention[d] = v ?? 0))} /></label>
          ))}
          <label className="field"><span>Max slowdown per segment (%)</span><NumInput value={model.maxSlowdownPct} min={0} max={200} onChange={(v) => update((x) => (x.activePlan.model.maxSlowdownPct = v ?? 60))} /></label>
          <label className="field"><span>Run intensity exponent</span><NumInput value={model.intensityExponent} min={0} max={5} step={0.1} onChange={(v) => update((x) => (x.activePlan.model.intensityExponent = v ?? 2))} /></label>
          <label className="field"><span>Running reference distance (km)</span><NumInput value={model.runReferenceDistanceKm} min={3} max={21.1} step={0.5} onChange={(v) => update((x) => (x.activePlan.model.runReferenceDistanceKm = v ?? 10))} /></label>
          <label className="field"><span>Default Riegel exponent</span><NumInput value={model.defaultRiegelExponent} min={1.01} max={1.15} step={0.01} onChange={(v) => update((x) => (x.activePlan.model.defaultRiegelExponent = v ?? 1.06))} /></label>
          <label className="field"><span>Interval → race pace penalty (%)</span><NumInput value={model.intervalToRacePct} min={0} max={20} step={0.5} onChange={(v) => update((x) => (x.activePlan.model.intervalToRacePct = v ?? 5))} /></label>
          <label className="field"><span>Fatigued-test penalty (%)</span><NumInput value={model.fatiguedTestPenaltyPct} min={0} max={30} step={0.5} onChange={(v) => update((x) => (x.activePlan.model.fatiguedTestPenaltyPct = v ?? 5))} /></label>
          <label className="field"><span>Doubles station factor</span><NumInput value={model.doublesStationFactor} min={0.3} max={1} step={0.01} onChange={(v) => update((x) => (x.activePlan.model.doublesStationFactor = v ?? 0.6))} /></label>
        </div>
      </Card>
    </div>
  )
}
