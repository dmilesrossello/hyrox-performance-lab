import { useMemo, useState } from 'react'
import { athletePrediction, teamPredictionFor, useStore } from '../state/store'
import { Card, Info, NumInput, Stat, TimeInput } from '../components/ui'
import { newId, type RaceRecord } from '../engine/records'
import { AccuracyReportView } from './Accuracy'
import { TeamProgress } from '../components/ProgressPanel'
import { DIVISIONS, DIVISION_IDS, STATION_META } from '../engine/standards'
import { formatDuration, formatPace } from '../engine/time'

/** Doubles team: combined prediction from two athletes' own data. */
export function Team() {
  const { workspace, updateWorkspace, setActive } = useStore()
  const team = workspace.team
  const [aEntry, bEntry] = team.memberIds.map((id) => workspace.athletes.find((x) => x.id === id)!)
  const aPred = useMemo(() => athletePrediction(aEntry.data), [aEntry.data])
  const bPred = useMemo(() => athletePrediction(bEntry.data), [bEntry.data])
  const A = aEntry.data.profile.name || 'Athlete A'
  const B = bEntry.data.profile.name || 'Athlete B'
  const t = useMemo(
    () => teamPredictionFor(workspace, (id) => (id === aEntry.id ? aPred : bPred)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aPred, bPred, workspace.team, aEntry.data.activePlan.roxzone],
  )
  const runSec = t.runs.reduce((s, r) => s + r.teamSec, 0)
  const stationSec = t.stations.reduce((s, x) => s + x.teamSec, 0)
  const aLimits = t.runs.filter((r) => r.limiter === 'a').length
  const bLimits = t.runs.filter((r) => r.limiter === 'b').length
  const aWork = t.stations.reduce((s, x) => s + x.aWorkSec, 0)
  const bWork = t.stations.reduce((s, x) => s + x.bWorkSec, 0)
  const doublesIds = DIVISION_IDS.filter((id) => DIVISIONS[id].format === 'doubles')

  return (
    <div className="stack">
      <div className="kpis">
        <Stat label={`${team.name} finish`} value={formatDuration(t.realisticSec, { forceHours: true })} sub={`${formatDuration(t.optimisticSec, { forceHours: true })} to ${formatDuration(t.conservativeSec, { forceHours: true })} likely`} />
        <Stat label="Running (together)" value={formatDuration(runSec)} sub={aLimits + bLimits ? `${aLimits > bLimits ? A : B} sets the pace on ${Math.max(aLimits, bLimits)} of 8 runs` : 'Evenly matched'} />
        <Stat label="Stations (shared)" value={formatDuration(stationSec)} sub={<><span className="who-a">{A} {Math.round((aWork / (aWork + bWork)) * 100)}%</span> · <span className="who-b">{B} {Math.round((bWork / (aWork + bWork)) * 100)}%</span> of work</>} />
        <Stat label="Roxzone" value={formatDuration(t.result.totals.roxzoneSec)} sub={team.roxzone ? 'Team setting' : `From ${A}'s race plan`} />
        {team.targetSec ? <Stat label="Target" value={formatDuration(team.targetSec, { forceHours: true })} sub={t.realisticSec <= team.targetSec ? 'On track' : `${formatDuration(t.realisticSec - team.targetSec)} to find`} tone={t.realisticSec <= team.targetSec ? 'good' : undefined} /> : null}
      </div>

      <TeamProgress />

      <div className="grid-2">
        <Card title="Who does what on each station" subtitle="Recommended split gives both of you the same working time, so the faster partner takes more. Type a share to plan your own split.">
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Station</th><th className="who-a">{A} solo</th><th className="who-b">{B} solo</th><th>Split</th><th>{A} share</th><th>Team</th></tr></thead>
              <tbody>
                {t.stations.map((s) => {
                  const custom = team.shareA[s.id] != null
                  return (
                    <tr key={s.id}>
                      <td>{STATION_META[s.id].name}</td>
                      <td className="mono">{formatDuration(s.aSoloSec)}</td>
                      <td className="mono">{formatDuration(s.bSoloSec)}</td>
                      <td>
                        <div className="share" title={`${A} ${Math.round(s.shareA * 100)}% / ${B} ${Math.round((1 - s.shareA) * 100)}%`}>
                          <span style={{ width: `${s.shareA * 100}%`, background: 'var(--run)' }} />
                          <span style={{ width: `${(1 - s.shareA) * 100}%`, background: 'var(--station)' }} />
                        </div>
                      </td>
                      <td>
                        <span className="row gap">
                          <NumInput value={Math.round(s.shareA * 100)} min={0} max={100} step={5} suffix="%" label={`${A} share of ${STATION_META[s.id].name}`} onChange={(v) => updateWorkspace((w) => { if (v == null) delete w.team.shareA[s.id]; else w.team.shareA[s.id] = v / 100 })} />
                          {custom && <button className="btn xs ghost" title="Back to recommended split" onClick={() => updateWorkspace((w) => { delete w.team.shareA[s.id] })}>auto</button>}
                        </span>
                      </td>
                      <td className="mono strong">{formatDuration(s.teamSec)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="stack">
          <Card title="Runs" subtitle="You run every kilometre together, so each one goes at the slower partner's pace after their own fatigue.">
            <div className="table-wrap">
              <table className="data-table compact">
                <thead><tr><th>Run</th><th className="who-a">{A}</th><th className="who-b">{B}</th><th>Team pace</th></tr></thead>
                <tbody>
                  {t.runs.map((r) => (
                    <tr key={r.index}>
                      <td>Run {r.index + 1}</td>
                      <td className={`mono ${r.limiter === 'a' ? 'strong' : 'muted'}`}>{formatPace(r.aSec)}</td>
                      <td className={`mono ${r.limiter === 'b' ? 'strong' : 'muted'}`}>{formatPace(r.bSec)}</td>
                      <td className="mono">{formatPace(r.teamSec)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Partners">
            {[{ e: aEntry, p: aPred, n: A, cls: 'who-a' }, { e: bEntry, p: bPred, n: B, cls: 'who-b' }].map(({ e, p, n, cls }) => (
              <div className="list-row" key={e.id}>
                <span><strong className={cls}>{n}</strong> <span className="muted small">solo {e.data.activePlan.division.name}: {formatDuration(p.realistic.totals.totalSec, { forceHours: true })} · {e.data.tests.length} tests · {p.dataQuality.label} data</span></span>
                <button className="btn xs ghost" onClick={() => setActive(e.id)}>Open</button>
              </div>
            ))}
          </Card>

          <TeamResults />

          <Card title="Team settings">
            <div className="form-grid">
              <label className="field"><span>Team name</span><input className="input" value={team.name} onChange={(e) => updateWorkspace((w) => (w.team.name = e.target.value))} /></label>
              <label className="field">
                <span>Division</span>
                <select className="input" value={team.divisionId} onChange={(e) => updateWorkspace((w) => (w.team.divisionId = e.target.value as typeof team.divisionId))}>
                  {doublesIds.map((id) => <option key={id} value={id}>{DIVISIONS[id].name}</option>)}
                </select>
              </label>
              <label className="field"><span>Target finish</span><TimeInput value={team.targetSec} allowEmpty placeholder="none" onChange={(v) => updateWorkspace((w) => (w.team.targetSec = v))} /></label>
              {[0, 1].map((k) => (
                <label className="field" key={k}>
                  <span>Partner {k + 1}</span>
                  <select className="input" value={team.memberIds[k]} onChange={(e) => updateWorkspace((w) => { const ids = [...w.team.memberIds] as [string, string]; ids[k] = e.target.value; if (ids[0] !== ids[1]) { w.team.memberIds = ids; w.team.shareA = {} } })}>
                    {workspace.athletes.map((x) => <option key={x.id} value={x.id}>{x.data.profile.name || x.id}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </Card>
        </div>
      </div>
      <h2 className="section-h">Team prediction accuracy</h2>
      <AccuracyReportView snapshots={workspace.teamSnapshots} races={workspace.teamResults} who={team.name} logHint="Log each doubles race in Team results above." />
      <Info>
        Built from each partner's own tests: fresh station times are rescaled to {DIVISIONS[team.divisionId].name} weights, work is split, and the doubles factor ({Math.round(t.plan.model.doublesStationFactor * 100)}% of solo time, covering changeovers and harder short bouts) is applied. Fatigue uses the more fatigue-prone partner. Uneven splits cost time because the busier partner rests less. These are model assumptions, not measured doubles data.
      </Info>
    </div>
  )
}

/** Logged D-Molition race results, used by the Accuracy page. */
function TeamResults() {
  const { workspace, updateWorkspace } = useStore()
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [name, setName] = useState('')
  const [total, setTotal] = useState<number | null>(null)
  const add = () => {
    if (!total) return
    const r: RaceRecord = { id: newId('trace'), date, kind: 'race', name: name || `${workspace.team.name} race`, divisionId: workspace.team.divisionId, totalSec: total, runSplitsSec: [], stationSplitsSec: {}, roxzoneSec: null, notes: '' }
    updateWorkspace((w) => (w.teamResults = [...w.teamResults, r].sort((a, b) => a.date.localeCompare(b.date))))
    setName('')
    setTotal(null)
  }
  return (
    <Card title="Team results" subtitle="Log each doubles race so the Accuracy page can compare it with what was predicted beforehand.">
      <div className="row gap wrap">
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Race date" />
        <input className="input grow" placeholder="Race (e.g. HYROX Madrid)" value={name} onChange={(e) => setName(e.target.value)} />
        <TimeInput value={total} allowEmpty placeholder="h:mm:ss" label="Finish time" onChange={setTotal} />
        <button className="btn primary xs" disabled={!total} onClick={add}>Add</button>
      </div>
      {workspace.teamResults.map((r) => (
        <div className="list-row" key={r.id}>
          <span>{r.name} <span className="muted small">{r.date} · {DIVISIONS[r.divisionId].name}</span></span>
          <span className="row gap">
            <span className="mono">{formatDuration(r.totalSec, { forceHours: true })}</span>
            <button className="btn xs ghost danger" onClick={() => window.confirm(`Delete ${r.name}?`) && updateWorkspace((w) => (w.teamResults = w.teamResults.filter((x) => x.id !== r.id)))}>Delete</button>
          </span>
        </div>
      ))}
    </Card>
  )
}
