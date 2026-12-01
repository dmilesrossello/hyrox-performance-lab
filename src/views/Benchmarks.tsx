import { useRef, useState } from 'react'
import { useStore } from '../state/store'
import { Badge, Card, Info } from '../components/ui'
import { validateDataset, type BenchmarkKind } from '../engine/benchmarks'
import { DIVISIONS, DIVISION_IDS, RULEBOOK_SOURCES, STATION_IDS } from '../engine/standards'
import { formatDuration } from '../engine/time'

const KIND_TONE: Record<BenchmarkKind, 'official' | 'third' | 'sci' | 'est'> = { official: 'official', 'third-party': 'third', scientific: 'sci', estimated: 'est' }

export function Benchmarks() {
  const { data, update, benchmarks, result } = useStore()
  const [err, setErr] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const divisionName = (id: string) => (id in DIVISIONS ? DIVISIONS[id as keyof typeof DIVISIONS].name : id)

  const onImport = async (f: File) => {
    try {
      const ds = validateDataset(JSON.parse(await f.text()))
      update((d) => {
        const ids = new Set(ds.sources.map((s) => s.id))
        d.customBenchmarks = {
          sources: [...d.customBenchmarks.sources.filter((s) => !ids.has(s.id)), ...ds.sources],
          entries: [...d.customBenchmarks.entries.filter((e) => !ids.has(e.sourceId)), ...ds.entries],
        }
      })
      setErr(null)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const totals = benchmarks.entries.filter((e) => e.metric === 'total' && e.divisionId !== 'mixed-sample')

  return (
    <div className="stack">
      <Card title="Benchmark database" subtitle="Only published, cited numbers. Nothing here is invented.">
        <Info>
          <strong>Coverage today.</strong> Public sources reachable for this build publish per-division finish times but not reliable per-station splits. Rather than fill gaps with guesses, station comparisons stay empty until you import a dataset (for example one built with <code>scripts/pyrox_benchmarks.py</code> from the open pyrox-client results data).
        </Info>
        <div className="source-list">
          {benchmarks.sources.map((s) => (
            <div key={s.id} className="source">
              <div className="row gap wrap">
                <Badge tone={KIND_TONE[s.kind]}>{s.kind}</Badge>
                <strong>{s.name}</strong>
              </div>
              <div className="small muted">{s.sampleSize} · {s.season} · retrieved {s.retrieved}</div>
              <div className="small">{s.notes}</div>
              {s.url && <a className="small" href={s.url} target="_blank" rel="noreferrer">{s.url}</a>}
              {data.customBenchmarks.sources.some((c) => c.id === s.id) && (
                <button className="btn xs ghost danger" onClick={() => update((d) => { d.customBenchmarks.sources = d.customBenchmarks.sources.filter((x) => x.id !== s.id); d.customBenchmarks.entries = d.customBenchmarks.entries.filter((x) => x.sourceId !== s.id) })}>Remove</button>
              )}
            </div>
          ))}
        </div>
        <div className="row gap">
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
          <button className="btn" onClick={() => file.current?.click()}>Import benchmark JSON</button>
          {err && <span className="error small">{err}</span>}
        </div>
      </Card>

      <Card title="Finish times by division" subtitle={`Your calculator: ${formatDuration(result.totals.totalSec, { forceHours: true })} (${data.activePlan.division.name})`}>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Division</th><th>Value</th><th>Statistic</th><th>Source</th><th>You vs this</th></tr></thead>
            <tbody>
              {totals.map((e, i) => {
                const src = benchmarks.sources.find((s) => s.id === e.sourceId)
                const mine = e.divisionId === data.activePlan.division.id
                return (
                  <tr key={i} className={mine ? 'hl' : ''}>
                    <td>{divisionName(e.divisionId)}{e.ageGroup ? ` · ${e.ageGroup}` : ''}</td>
                    <td className="mono">{formatDuration(e.valueSec, { forceHours: true })}</td>
                    <td className="small">{e.statistic === 'median-or-mean' ? 'median or mean (source ambiguous)' : e.statistic}{e.percentile != null && e.percentile !== 50 ? ` P${e.percentile}` : ''}</td>
                    <td>{src && <Badge tone={KIND_TONE[src.kind]}>{src.kind}</Badge>}</td>
                    <td className="mono">{mine ? (result.totals.totalSec <= e.valueSec ? `${formatDuration(e.valueSec - result.totals.totalSec)} faster` : `${formatDuration(result.totals.totalSec - e.valueSec)} slower`) : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Other benchmark entries">
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Metric</th><th>Division / sample</th><th>Value</th><th>Label</th></tr></thead>
            <tbody>
              {benchmarks.entries.filter((e) => e.metric !== 'total' || e.divisionId === 'mixed-sample').map((e, i) => (
                <tr key={i}><td>{e.metric}</td><td>{divisionName(e.divisionId)}{e.ageGroup ? ` · ${e.ageGroup}` : ''}</td><td className="mono">{formatDuration(e.valueSec)}</td><td className="small muted">{e.label}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Official division standards" subtitle="HYROX 25/26 rulebooks. Loads are copied into each plan and can be edited in the calculator if the rules change.">
        <div className="table-wrap">
          <table className="data-table compact">
            <thead>
              <tr><th>Division</th>{STATION_IDS.map((id) => <th key={id}>{DIVISIONS.menOpen.stations[id].short}</th>)}</tr>
            </thead>
            <tbody>
              {DIVISION_IDS.map((d) => (
                <tr key={d}>
                  <td>{DIVISIONS[d].name}</td>
                  {STATION_IDS.map((id) => {
                    const s = DIVISIONS[d].stations[id]
                    return (
                      <td key={id} className="small">
                        {s.quantity} {s.unit}
                        <div className="muted">{s.loadKg != null ? s.loadLabel : ''}</div>
                        {s.verification !== 'rulebook' && <span className={`vflag ${s.verification}`} title={s.verification === 'secondary' ? 'Matches published values; rulebook section read via summary. Verify against the current rulebook.' : 'Not confirmed in the rulebook text read: placeholder.'}>{s.verification === 'secondary' ? '◦' : '?'}</span>}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">◦ = value confirmed by secondary publication; ? = unverified placeholder (Mixed Doubles loads). No mark = read verbatim from the rulebook.</p>
        <ul className="plain small">
          {RULEBOOK_SOURCES.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}
        </ul>
        {DIVISIONS[data.activePlan.division.id].notes.map((n, i) => <p key={i} className="small muted">{n}</p>)}
      </Card>
    </div>
  )
}
