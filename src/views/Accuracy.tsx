import { useMemo } from 'react'
import { useStore } from '../state/store'
import { Card, Info, Stat } from '../components/ui'
import { accuracyReport, HORIZONS, type ErrorSummary } from '../engine/accuracy'
import type { PredictionSnapshot, RaceRecord } from '../engine/records'
import { formatDuration } from '../engine/time'
import { STATION_META, type StationId } from '../engine/standards'
import { download, toCSV } from '../storage/export'

const signed = (sec: number) => `${sec >= 0 ? '+' : '-'}${formatDuration(Math.abs(sec))}`

/** Athlete accuracy page (Progress section). */
export function Accuracy() {
  const { data } = useStore()
  return <AccuracyReportView snapshots={data.predictions} races={data.races} who={data.profile.name || 'you'} logHint="Log each race under Train → Log → Races & simulations." />
}

export function AccuracyReportView({ snapshots, races, who, logHint }: { snapshots: PredictionSnapshot[]; races: RaceRecord[]; who: string; logHint: string }) {
  const rep = useMemo(() => accuracyReport(snapshots, races), [snapshots, races])
  const auto = snapshots.filter((s) => s.auto)
  const first = snapshots[0]?.date
  const o = rep.overall
  const segName = (k: string) => (k.startsWith('run') ? `Run ${k.slice(3)}` : STATION_META[k as StationId]?.name ?? k)

  const exportCSV = () =>
    download(
      `hyrox-prediction-snapshots-${who.toLowerCase()}.csv`,
      toCSV(
        ['date', 'auto', 'model_version', 'division', 'realistic_s', 'p10_s', 'p90_s', 'run_s', 'station_s', 'roxzone_s', 'data_quality', 'tests', 'races', 'segments_json'],
        snapshots.map((s) => [s.date, s.auto ? 'yes' : 'no', s.modelVersion ?? '', s.divisionId, Math.round(s.realisticSec), Math.round(s.optimisticSec), Math.round(s.conservativeSec), Math.round(s.runSec), Math.round(s.stationSec), Math.round(s.roxzoneSec), s.dataQualityScore ?? '', s.testCount ?? '', s.raceCount ?? '', s.segments ? JSON.stringify(s.segments.map((x) => [x.key, Math.round(x.p50), Math.round(x.p10), Math.round(x.p90)])) : '']),
      ),
      'text/csv',
    )

  return (
    <div className="stack">
      <div className="kpis">
        <Stat label="Predictions saved" value={String(snapshots.length)} sub={first ? `${auto.length} automatic since ${first}` : 'Starts automatically'} />
        <Stat label="Races to compare" value={String(rep.latest.length)} sub={`${races.length} result${races.length === 1 ? '' : 's'} logged`} />
        <Stat label="Average error" value={o.n ? formatDuration(o.maeSec) : '-'} sub={o.n ? `${o.mapePct.toFixed(1)}% · last prediction before each race` : 'Needs a race result'} />
        <Stat label="Bias" value={o.n ? signed(o.biasSec) : '-'} sub={o.n ? (o.biasSec > 0 ? 'Predictions too slow on average' : 'Predictions too fast on average') : 'Positive = too slow'} />
        <Stat label="Inside likely range" value={o.n ? `${Math.round(o.coverage * 100)}%` : '-'} sub="Should be about 80%" tone={o.n && Math.abs(o.coverage - 0.8) <= 0.15 ? 'good' : undefined} />
      </div>

      {!rep.latest.length && (
        <Info>
          Predictions for {who} are being saved automatically: once a day when anything changes, and at least weekly when you open the app. Each one records the model version, the data behind it and all 16 segments with their range.
          When a race is logged, every prediction made in the 6 months before it is compared with the result. {logHint}
        </Info>
      )}

      {rep.latest.length > 0 && (
        <div className="grid-2">
          <Card title="By how far ahead the prediction was made" subtitle="Last prediction in each window, per race.">
            <SummaryTable rows={rep.byHorizon.map((h) => ({ label: h.label, s: h.summary }))} />
          </Card>
          <Card title="By model version" subtitle="Did changes to the model make it better?">
            <SummaryTable rows={rep.byVersion.map((v) => ({ label: `v${v.version}`, s: v.summary }))} />
          </Card>
        </div>
      )}

      {rep.latest.length > 0 && (
        <Card title="Each race" subtitle="Last prediction before the race vs the result. Positive error = predicted too slow.">
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Race</th><th>Result</th><th>Predicted</th><th>Made</th><th>Likely range</th><th>Error</th><th>In range</th></tr></thead>
              <tbody>
                {rep.latest.map((p) => (
                  <tr key={p.raceId}>
                    <td>{p.raceName} <span className="muted small">{p.raceDate}</span></td>
                    <td className="mono">{formatDuration(p.actualSec, { forceHours: true })}</td>
                    <td className="mono">{formatDuration(p.predictedSec, { forceHours: true })}</td>
                    <td className="small muted">{p.daysOut} days before (v{p.modelVersion})</td>
                    <td className="mono small">{formatDuration(p.p10, { forceHours: true })} to {formatDuration(p.p90, { forceHours: true })}</td>
                    <td className="mono">{signed(p.errorSec)} <span className="muted small">({p.errorPct.toFixed(1)}%)</span></td>
                    <td>{p.inRange ? <span className="good">yes</span> : <span className="bad">no</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {rep.segmentBias.length > 0 && (
        <Card title="Which segments the model gets wrong" subtitle="Average predicted minus actual, from races logged with splits. Positive = predicted too slow.">
          <div className="bars">
            {rep.segmentBias.map((b) => (
              <div className="list-row" key={b.key}><span>{segName(b.key)} <span className="muted small">n = {b.n}</span></span><span className={`mono ${Math.abs(b.biasSec) < 5 ? 'muted' : ''}`}>{signed(b.biasSec)}</span></div>
            ))}
          </div>
        </Card>
      )}

      <div className="row gap wrap">
        <button className="btn ghost" onClick={exportCSV} disabled={!snapshots.length}>Export all predictions (CSV)</button>
        <span className="small muted">Every saved prediction with its segments, for your own analysis. Windows: {HORIZONS.map((h) => h.label).join(', ')}.</span>
      </div>
      <p className="small muted">With a few races this shows how far off the model is and which way it leans; it cannot statistically prove accuracy. That needs many races. See the white paper, section on measuring accuracy.</p>
    </div>
  )
}

function SummaryTable({ rows }: { rows: { label: string; s: ErrorSummary }[] }) {
  return (
    <div className="table-wrap">
      <table className="data-table compact">
        <thead><tr><th /><th>Races</th><th>Avg error</th><th>Bias</th><th>In range</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td className="mono">{r.s.n}</td>
              <td className="mono">{r.s.n ? `${formatDuration(r.s.maeSec)} (${r.s.mapePct.toFixed(1)}%)` : '-'}</td>
              <td className="mono">{r.s.n ? signed(r.s.biasSec) : '-'}</td>
              <td className="mono">{r.s.n ? `${Math.round(r.s.coverage * 100)}%` : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
