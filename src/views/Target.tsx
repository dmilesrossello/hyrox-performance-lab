import { useMemo, useState } from 'react'
import { useStore } from '../state/store'
import { Badge, Card, Delta, Segmented, Stat, TimeInput } from '../components/ui'
import { analyseTarget } from '../engine/target'
import { formatDuration, formatPace } from '../engine/time'
import { improveEverything, improveFatigue, improveRoxzone, improveRunning, improveStations, improveWeighted, compose } from '../engine/levers'
import { fatigueCosts } from '../engine/analytics'
import { newId } from '../engine/records'
import type { RacePlan } from '../engine/model'
import type { StationId } from '../engine/standards'

const PRESETS = [90, 85, 80, 75, 70, 65, 60].map((m) => m * 60)

export function Target() {
  const { data, update, prediction, plan: calcPlan } = useStore()
  const [source, setSource] = useState<'calculator' | 'prediction'>('calculator')
  const plan = source === 'calculator' ? calcPlan : prediction.plan
  const target = data.profile.targetSec ?? 85 * 60
  const weights = useMemo(() => {
    const w: Partial<Record<StationId, number>> = {}
    for (const c of fatigueCosts(plan)) w[c.stationId] = c.ownSec + c.downstreamSec
    return w
  }, [plan])
  const a = useMemo(() => analyseTarget(plan, target, weights), [plan, target, weights])
  const req = a.required

  const levers: Record<string, (p: RacePlan, x: number) => RacePlan> = {
    balanced: improveEverything,
    running: improveRunning,
    stations: improveStations(),
    weakness: improveWeighted(weights),
    fatigue: improveFatigue,
    runStations: compose(improveRunning, improveStations()),
  }
  const saveStrategy = (id: string, name: string, x: number) => {
    const lever = levers[id]
    if (!lever) return
    const now = new Date().toISOString().slice(0, 10)
    update((d) => d.scenarios.push({ id: newId('scn'), name: `E - Target ${formatDuration(target, { forceHours: true })} (${name})`, notes: `${(x * 100).toFixed(1)}% improvement`, createdAt: now, updatedAt: now, plan: lever(plan, x) }))
  }

  return (
    <div className="stack">
      <Card title="Target time calculator" subtitle="Solved through the full fatigue model, so a faster station also shortens the runs after it.">
        <div className="row gap wrap">
          <label className="field">
            <span>Target finish</span>
            <TimeInput value={target} min={1800} onChange={(v) => v && update((d) => (d.profile.targetSec = v))} placeholder="h:mm:ss" />
          </label>
          <div className="row gap wrap">
            {PRESETS.map((p) => (
              <button key={p} className={`btn xs ${p === target ? 'primary' : 'ghost'}`} onClick={() => update((d) => (d.profile.targetSec = p))}>
                {formatDuration(p, { forceHours: true })}
              </button>
            ))}
          </div>
          <Segmented value={source} onChange={setSource} options={[{ value: 'calculator', label: 'From calculator' }, { value: 'prediction', label: 'From prediction' }]} />
        </div>
        <div className="stat-row">
          <Stat label="Current" value={formatDuration(a.current.totals.totalSec, { forceHours: true })} />
          <Stat label="Target" value={formatDuration(target, { forceHours: true })} tone="accent" />
          <Stat label="Gap" value={a.achieved ? 'On target' : formatDuration(a.gapSec)} sub={a.achieved ? `${formatDuration(-a.gapSec)} to spare` : `${((a.gapSec / a.current.totals.totalSec) * 100).toFixed(1)}% faster needed`} tone={a.achieved ? 'good' : 'bad'} />
          <Stat label="Required avg pace" value={formatPace(req.totals.avgRunPaceSec)} sub={<>now {formatPace(a.current.totals.avgRunPaceSec)}</>} />
          <Stat label="Required station total" value={formatDuration(req.totals.stationSec)} sub={<>now {formatDuration(a.current.totals.stationSec)}</>} />
          <Stat label="Required Roxzone" value={formatDuration(req.totals.roxzoneSec)} sub={<>now {formatDuration(a.current.totals.roxzoneSec)}</>} />
        </div>
        {a.requiredX == null && <p className="error small">Not reachable even with 50% improvement everywhere. Check the target.</p>}
      </Card>

      <div className="grid-2">
        <Card title="Strategies that reach the target" subtitle="Each row is a different way to close the same gap.">
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Strategy</th><th>Improvement needed</th><th>Result</th><th /></tr></thead>
              <tbody>
                {a.strategies.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.name}</strong><div className="small muted">{s.description}</div></td>
                    <td className="mono">{s.x == null ? <Badge tone="warn">not reachable</Badge> : s.x === 0 ? 'none' : `${(s.x * 100).toFixed(1)}%`}</td>
                    <td className="mono">{formatDuration(s.result.totals.totalSec, { forceHours: true })}<div className="small muted">pace {formatPace(s.result.totals.avgRunPaceSec)}</div></td>
                    <td>{s.x != null && s.x > 0 && levers[s.id] && <button className="btn xs ghost" onClick={() => saveStrategy(s.id, s.name, s.x!)}>Save scenario</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">Roxzone-first spends up to a 60% Roxzone cut ({formatDuration(a.current.totals.roxzoneSec * 0.6)}) before touching fitness: e.g. {formatDuration(improveRoxzone(plan, 0.6).roxzone.entrySec)} entry per station.</p>
        </Card>

        <Card title="Running vs station combinations" subtitle="For each running improvement, the station improvement still needed.">
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Running faster by</th><th>New avg pace</th><th>Stations faster by</th></tr></thead>
              <tbody>
                {a.combos.map((c) => (
                  <tr key={c.runPct}>
                    <td className="mono">{c.runPct}%</td>
                    <td className="mono">{formatPace(a.current.totals.avgRunPaceSec * (1 - c.runPct / 100))}</td>
                    <td className="mono">{c.stationPct == null ? <Badge tone="warn">&gt; 50%</Badge> : c.stationPct === 0 ? 'none' : `${c.stationPct.toFixed(1)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card title="Required segment times (balanced strategy)" subtitle="Segments sorted by how much time they must give up.">
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Segment</th><th>Now</th><th>Required</th><th>Change</th></tr></thead>
            <tbody>
              {a.segmentGaps.map((g) => (
                <tr key={g.key}><td>{g.name}</td><td className="mono">{formatDuration(g.currentSec)}</td><td className="mono">{formatDuration(g.requiredSec)}</td><td><Delta sec={-g.deltaSec} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
