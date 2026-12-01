import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useStore } from '../state/store'
import { Badge, Card, Delta, Info, NumInput, Segmented, TimeInput } from '../components/ui'
import { emptyTest, newId, testKey, testLabel, type RaceRecord, type TestCategory, type TestRecord } from '../engine/records'
import { DIVISIONS, DIVISION_IDS, STATION_IDS, STATION_META, type StationId } from '../engine/standards'
import { isDuplicate, isUsefulPiece, parseErgCSV, pieceToTest, type ErgPiece } from '../engine/ergImport'
import { formatDuration, formatPace } from '../engine/time'
import { download, racesToCSV, stationName, testsToCSV } from '../storage/export'
import { C, axisProps, tooltipStyle } from '../components/chartTheme'
import { FitImportPanel } from '../components/FitImportPanel'

const today = () => new Date().toISOString().slice(0, 10)

const CATEGORY_INFO: Record<TestCategory, { label: string; help: string }> = {
  run_tt: { label: 'Running time trial', help: 'Fresh, all-out 1 km / 3 km / 5 km / 10 km. Two or more distances fit your personal endurance curve (Riegel exponent).' },
  intervals: { label: '8 x 1 km intervals', help: 'Enter each split. Average pace estimates repeated-running speed; the fade from first to last reps estimates endurance.' },
  hybrid_run: { label: 'Hybrid run', help: '1 km run immediately after a station at race effort. Compared with your fresh pace to personalise how much that station slows your next run.' },
  stage_sim: { label: 'Benchmark workout (multi-stage)', help: 'Race-order simulation of the first N run + station pairs at race weights (default 5 stages: Run, SkiErg, Run, Sled Push, Run, Sled Pull, Run, BBJ, Run, Row). Gives fatigued station times and real run-after-station decay; the engine uses it to infer station base times and personal transition fatigue. Repeat it every 4-6 weeks as your benchmark. Tip: press lap on your watch for every run and station, then upload the file under Watch files to fill this in automatically with heart rate.' },
  station: { label: 'Station test', help: 'Time for a station. Use race weight and distance if you can; otherwise the engine scales it (load and distance exponents are in Model settings).' },
  custom: { label: 'Custom test', help: 'Anything else you want to track over time (not used by the prediction engine).' },
}

interface Snapshot {
  label: string
  predSec: number
  calcSec: number
  pace: number
  stations: Record<StationId, number>
  fatigue: number
}

export function Testing() {
  const { data, update, prediction, result } = useStore()
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const track = (label: string) =>
    setSnap({
      label,
      predSec: prediction.realistic.totals.totalSec,
      calcSec: result.totals.totalSec,
      pace: prediction.running.freshPaceSec,
      stations: Object.fromEntries(STATION_IDS.map((id) => [id, prediction.stations[id].baseSec])) as Record<StationId, number>,
      fatigue: prediction.plan.athlete.fatigueSensitivity,
    })
  const [tab, setTab] = useState<'tests' | 'races' | 'ergs' | 'fit'>('tests')
  return (
    <div className="stack">
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'tests', label: `Fitness tests (${data.tests.length})` },
          { value: 'races', label: `Races & simulations (${data.races.length})` },
          { value: 'fit', label: 'Watch files (FIT)' },
          { value: 'ergs', label: 'Erg files' },
        ]}
      />
      {snap && <ImpactBanner snap={snap} onClose={() => setSnap(null)} />}
      {tab === 'tests' ? <TestsPanel track={track} /> : tab === 'races' ? <RacesPanel track={track} /> : tab === 'fit' ? <FitImportPanel track={track} onDone={() => setTab('tests')} /> : <ErgImportPanel track={track} onDone={() => setTab('tests')} />}
      <div className="row gap wrap">
        <button className="btn ghost" onClick={() => download('hyrox-tests.csv', testsToCSV(data.tests), 'text/csv')}>Export tests CSV</button>
        <button className="btn ghost" onClick={() => download('hyrox-races.csv', racesToCSV(data.races), 'text/csv')}>Export races CSV</button>
        {data.tests.some((t) => t.notes.startsWith('Example from the brief')) && (
          <button className="btn ghost danger" onClick={() => confirmAndRun('Remove the example tests?', () => update((d) => (d.tests = d.tests.filter((t) => !t.notes.startsWith('Example from the brief')))))}>
            Remove example tests
          </button>
        )}
      </div>
    </div>
  )
}

function confirmAndRun(msg: string, fn: () => void) {
  if (window.confirm(msg)) fn()
}

function TestsPanel({ track }: { track: (label: string) => void }) {
  const { data, update } = useStore()
  const [draft, setDraft] = useState<TestRecord | null>(null)
  const [historyKey, setHistoryKey] = useState<string | null>(null)

  const sorted = useMemo(() => [...data.tests].sort((a, b) => b.date.localeCompare(a.date)), [data.tests])
  const keys = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of data.tests) m.set(testKey(t), testLabel(t, stationName))
    return [...m.entries()]
  }, [data.tests])
  const activeKey = historyKey ?? keys[0]?.[0] ?? null

  const save = (t: TestRecord) => {
    track(`Saved: ${testLabel(t, stationName)} (${formatDuration(t.resultSec)})`)
    update((d) => {
      const i = d.tests.findIndex((x) => x.id === t.id)
      if (i >= 0) d.tests[i] = t
      else d.tests.push(t)
    })
    setDraft(null)
  }

  return (
    <div className="grid-2">
      <Card
        title="Test log"
        subtitle="The prediction engine uses the most recent test of each kind."
        actions={
          <div className="row gap wrap">
            {(Object.keys(CATEGORY_INFO) as TestCategory[]).map((c) => (
              <button key={c} className="btn xs" onClick={() => setDraft(defaultsFor(c))}>
                + {CATEGORY_INFO[c].label}
              </button>
            ))}
          </div>
        }
      >
        {draft && <TestForm key={draft.id} initial={draft} onSave={save} onCancel={() => setDraft(null)} />}
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Test</th>
                <th>Result</th>
                <th>Details</th>
                <th>State</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sorted.map((t) => (
                <tr key={t.id}>
                  <td className="mono">{t.date}</td>
                  <td>{testLabel(t, stationName)}</td>
                  <td className="mono">{formatDuration(t.resultSec)}{t.category === 'run_tt' && t.distanceM ? <span className="muted small"> {formatPace(t.resultSec / (t.distanceM / 1000))}</span> : null}</td>
                  <td className="small muted">
                    {[t.loadKg ? `${t.loadKg} kg` : null, t.distanceM && t.category === 'station' ? `${t.distanceM} m` : null, t.reps ? `${t.reps} reps` : null, t.restSec ? `rest ${t.restSec}s` : null, t.avgHr ? `HR ${t.avgHr}` : null, t.splitsSec.length ? `${t.splitsSec.length} splits` : null, t.notes || null]
                      .filter(Boolean)
                      .join(' · ')}
                  </td>
                  <td>{t.condition === 'fatigued' ? <Badge tone="warn">fatigued</Badge> : <Badge>fresh</Badge>}</td>
                  <td className="row-actions">
                    <button className="btn xs ghost" onClick={() => setDraft(structuredClone(t))}>Edit</button>
                    <button className="btn xs ghost danger" onClick={() => confirmAndRun('Delete this test?', () => { track(`Deleted: ${testLabel(t, stationName)}`); update((d) => (d.tests = d.tests.filter((x) => x.id !== t.id))) })}>Delete</button>
                  </td>
                </tr>
              ))}
              {!sorted.length && (
                <tr>
                  <td colSpan={6} className="muted">No tests yet. Add one above.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Progress over time" subtitle="Lower is better.">
        {keys.length ? (
          <>
            <select className="input" value={activeKey ?? ''} onChange={(e) => setHistoryKey(e.target.value)}>
              {keys.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <HistoryChart tests={data.tests.filter((t) => testKey(t) === activeKey)} />
          </>
        ) : (
          <p className="muted">Add tests to see progress.</p>
        )}
        <Info>
          <strong>Recommended testing battery</strong>
          <ul>
            <li>Running: 1 km and 5 km time trials (fresh, separate days), optionally 3 km / 10 km.</li>
            <li>Repeatability: 8 x 1 km at goal race pace with 60-90 s rest, record every split.</li>
            <li>Stations: each station at race weight and distance, fresh.</li>
            <li>Hybrid: 1 km at race effort straight after a station (start with sled push, burpee broad jumps, lunges).</li>
            <li>Calibration: log every HYROX race and full simulation with splits.</li>
          </ul>
        </Info>
      </Card>
    </div>
  )
}

function defaultsFor(c: TestCategory): TestRecord {
  const t = emptyTest(c, today())
  if (c === 'run_tt') t.distanceM = 5000
  if (c === 'intervals') {
    t.distanceM = 1000
    t.restSec = 90
    t.splitsSec = Array(8).fill(0)
  }
  if (c === 'hybrid_run') {
    t.distanceM = 1000
    t.afterStationId = 'sledPush'
  }
  if (c === 'station') {
    t.stationId = 'skierg'
    t.distanceM = 1000
  }
  if (c === 'stage_sim') {
    t.reps = 5
    t.splitsSec = Array(10).fill(0)
  }
  return t
}

function TestForm({ initial, onSave, onCancel }: { initial: TestRecord; onSave: (t: TestRecord) => void; onCancel: () => void }) {
  const { data } = useStore()
  const [t, setT] = useState<TestRecord>(initial)
  const set = (patch: Partial<TestRecord>) => setT((x) => ({ ...x, ...patch }))
  const div = data.activePlan.division
  const std = t.stationId ? div.stations[t.stationId] : null

  const validSplits = t.splitsSec.filter((s) => s > 0)
  const result =
    t.category === 'intervals' && validSplits.length
      ? validSplits.reduce((a, b) => a + b, 0) / validSplits.length
      : t.category === 'stage_sim'
        ? validSplits.reduce((a, b) => a + b, 0)
        : t.resultSec
  const errors: string[] = []
  if (!t.date) errors.push('Date is required.')
  if (t.category === 'stage_sim') {
    if (!(t.splitsSec[0] > 0 && t.splitsSec[1] > 0)) errors.push('Enter at least Run 1 and the first station.')
  } else if (!(result > 0)) errors.push(t.category === 'intervals' ? 'Enter at least one split.' : 'Result time is required.')
  if (t.category === 'run_tt' && !(t.distanceM && t.distanceM > 0)) errors.push('Distance is required.')
  if (t.category === 'custom' && !t.customName.trim()) errors.push('Name the custom test.')

  return (
    <div className="form-panel">
      <h3>{CATEGORY_INFO[t.category].label}</h3>
      <p className="muted small">{CATEGORY_INFO[t.category].help}</p>
      <div className="form-grid">
        <label className="field">
          <span>Date</span>
          <input className="input" type="date" value={t.date} max={today()} onChange={(e) => set({ date: e.target.value })} />
        </label>
        {t.category === 'custom' && (
          <label className="field">
            <span>Test name</span>
            <input className="input" value={t.customName} onChange={(e) => set({ customName: e.target.value })} placeholder="e.g. 2 km row" />
          </label>
        )}
        {t.category === 'run_tt' && (
          <label className="field">
            <span>Distance</span>
            <select className="input" value={t.distanceM ?? 5000} onChange={(e) => set({ distanceM: Number(e.target.value) })}>
              {[1000, 3000, 5000, 10000].map((d) => (
                <option key={d} value={d}>{d / 1000} km</option>
              ))}
            </select>
          </label>
        )}
        {t.category === 'station' && (
          <label className="field">
            <span>Station</span>
            <select
              className="input"
              value={t.stationId ?? 'skierg'}
              onChange={(e) => {
                const id = e.target.value as StationId
                const s = div.stations[id]
                set({ stationId: id, distanceM: s.unit === 'm' ? s.quantity : null, reps: s.unit === 'reps' ? s.quantity : null, loadKg: s.loadKg })
              }}
            >
              {STATION_IDS.map((id) => (
                <option key={id} value={id}>{STATION_META[id].name}</option>
              ))}
            </select>
          </label>
        )}
        {t.category === 'hybrid_run' && (
          <label className="field">
            <span>Station before the run</span>
            <select className="input" value={t.afterStationId ?? 'sledPush'} onChange={(e) => set({ afterStationId: e.target.value as StationId })}>
              {STATION_IDS.slice(0, 7).map((id) => (
                <option key={id} value={id}>{STATION_META[id].name}</option>
              ))}
              <option value="wallBalls" disabled>Wall Balls (no run follows in a race)</option>
            </select>
          </label>
        )}
        {t.category === 'stage_sim' && (
          <label className="field">
            <span>Stages</span>
            <select className="input" value={Math.floor(t.splitsSec.length / 2)} onChange={(e) => { const n = Number(e.target.value); setT((x) => ({ ...x, reps: n, splitsSec: Array.from({ length: n * 2 }, (_, i) => x.splitsSec[i] ?? 0) })) }}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} stages{n === 8 ? ' (full simulation)' : n === 5 ? ' (recommended)' : ''}</option>)}
            </select>
          </label>
        )}
        {t.category !== 'intervals' && t.category !== 'stage_sim' && (
          <label className="field">
            <span>{t.category === 'hybrid_run' ? '1 km run time' : 'Result'}</span>
            <TimeInput value={t.resultSec || null} allowEmpty placeholder="m:ss" onChange={(v) => set({ resultSec: v ?? 0 })} decimals />
          </label>
        )}
        {(t.category === 'station' || t.category === 'custom') && (
          <>
            <label className="field">
              <span>{std?.unit === 'reps' ? 'Reps' : 'Distance (m)'}</span>
              <NumInput
                value={std?.unit === 'reps' ? t.reps : t.distanceM}
                allowEmpty
                min={1}
                max={50000}
                onChange={(v) => (std?.unit === 'reps' ? set({ reps: v }) : set({ distanceM: v }))}
              />
            </label>
            <label className="field">
              <span>Weight used (kg)</span>
              <NumInput value={t.loadKg} allowEmpty min={0} max={500} onChange={(v) => set({ loadKg: v })} />
              {std?.loadKg != null && <span className="muted small">Race: {std.loadLabel}</span>}
            </label>
          </>
        )}
        <label className="field">
          <span>Rest periods (s)</span>
          <NumInput value={t.restSec} allowEmpty min={0} max={3600} onChange={(v) => set({ restSec: v })} />
        </label>
        <label className="field">
          <span>Condition</span>
          <select className="input" value={t.condition} onChange={(e) => set({ condition: e.target.value as TestRecord['condition'] })}>
            <option value="fresh">Fresh</option>
            <option value="fatigued">Fatigued</option>
          </select>
        </label>
        <label className="field">
          <span>Avg HR</span>
          <NumInput value={t.avgHr} allowEmpty min={40} max={230} onChange={(v) => set({ avgHr: v })} />
        </label>
        <label className="field">
          <span>Max HR</span>
          <NumInput value={t.maxHr} allowEmpty min={40} max={240} onChange={(v) => set({ maxHr: v })} />
        </label>
      </div>
      {t.category === 'stage_sim' && (
        <div className="splits">
          <span className="muted small">Splits in race order, at race weights (runs 1 km each)</span>
          <div className="split-inputs">
            {t.splitsSec.map((s, i) => (
              <label key={i} className="mini-field">
                <span>{i % 2 === 0 ? `Run ${i / 2 + 1}` : STATION_META[STATION_IDS[(i - 1) / 2]].short}</span>
                <TimeInput value={s || null} allowEmpty onChange={(v) => setT((x) => ({ ...x, splitsSec: x.splitsSec.map((y, j) => (j === i ? v ?? 0 : y)) }))} />
              </label>
            ))}
          </div>
          {result > 0 && <p className="small">Total work time {formatDuration(result)} (transitions not included)</p>}
        </div>
      )}
      {t.category === 'intervals' && (
        <div className="splits">
          <span className="muted small">Splits (1 km each)</span>
          <div className="split-inputs">
            {t.splitsSec.map((s, i) => (
              <label key={i} className="mini-field">
                <span>#{i + 1}</span>
                <TimeInput value={s || null} allowEmpty onChange={(v) => setT((x) => ({ ...x, splitsSec: x.splitsSec.map((y, j) => (j === i ? v ?? 0 : y)) }))} />
              </label>
            ))}
          </div>
          {validSplits.length > 0 && <p className="small">Average {formatDuration(result)} · fade {validSplits.length >= 4 ? `${(((validSplits.at(-1)! + validSplits.at(-2)!) / (validSplits[0] + validSplits[1]) - 1) * 100).toFixed(1)}%` : 'n/a'}</p>}
        </div>
      )}
      <label className="field">
        <span>Notes</span>
        <textarea className="input" rows={2} value={t.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>
      {errors.length > 0 && <p className="error small">{errors.join(' ')}</p>}
      <div className="row gap">
        <button className="btn primary" disabled={errors.length > 0} onClick={() => onSave({ ...t, resultSec: result })}>Save test</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

function HistoryChart({ tests }: { tests: TestRecord[] }) {
  const pts = [...tests].sort((a, b) => a.date.localeCompare(b.date)).map((t) => ({ date: t.date, sec: t.resultSec }))
  if (pts.length < 2) return <p className="muted small">Log this test at least twice to see a trend. Latest: {pts[0] ? formatDuration(pts[0].sec) : 'n/a'}</p>
  const first = pts[0].sec
  const last = pts.at(-1)!.sec
  return (
    <>
      <p className="small">
        {formatDuration(first)} → {formatDuration(last)}{' '}
        <span className={last < first ? 'good' : 'bad'}>({(((last - first) / first) * 100).toFixed(1)}%)</span>
      </p>
      <div className="chart-h">
        <ResponsiveContainer>
          <LineChart data={pts} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="date" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={(v) => formatDuration(v)} domain={['auto', 'auto']} width={48} />
            <Tooltip {...tooltipStyle} formatter={(v) => formatDuration(Number(v))} />
            <Line isAnimationActive={false} type="monotone" dataKey="sec" name="Result" stroke={C.run} strokeWidth={2} dot={{ r: 4, fill: C.run, stroke: C.surface, strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

function emptyRace(divisionId: RaceRecord['divisionId']): RaceRecord {
  return { id: newId('race'), date: today(), kind: 'race', name: '', divisionId, totalSec: 0, runSplitsSec: Array(8).fill(null), stationSplitsSec: {}, roxzoneSec: null, notes: '' }
}

function RacesPanel({ track }: { track: (label: string) => void }) {
  const { data, update } = useStore()
  const [draft, setDraft] = useState<RaceRecord | null>(null)
  const sorted = [...data.races].sort((a, b) => b.date.localeCompare(a.date))
  const save = (r: RaceRecord) => {
    track(`Saved: ${r.name || r.kind} ${formatDuration(r.totalSec, { forceHours: true })}`)
    update((d) => {
      const i = d.races.findIndex((x) => x.id === r.id)
      if (i >= 0) d.races[i] = r
      else d.races.push(r)
    })
    setDraft(null)
  }
  return (
    <Card
      title="Races & simulations"
      subtitle="Each result recalibrates the prediction engine (recent results count more; races count more than simulations). Splits make calibration much more precise."
      actions={<button className="btn" onClick={() => setDraft(emptyRace(data.activePlan.division.id))}>+ Log result</button>}
    >
      {draft && <RaceForm key={draft.id} initial={draft} onSave={save} onCancel={() => setDraft(null)} />}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Event</th>
              <th>Division</th>
              <th>Total</th>
              <th>Splits</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.date}</td>
                <td>{r.name || '(unnamed)'} <Badge tone={r.kind === 'race' ? 'good' : 'neutral'}>{r.kind}</Badge></td>
                <td>{DIVISIONS[r.divisionId].name}</td>
                <td className="mono">{formatDuration(r.totalSec, { forceHours: true })}</td>
                <td className="small muted">{r.runSplitsSec.filter((x) => x).length}/8 runs · {Object.values(r.stationSplitsSec).filter((x) => x).length}/8 stations</td>
                <td className="row-actions">
                  <button className="btn xs ghost" onClick={() => setDraft(structuredClone(r))}>Edit</button>
                  <button className="btn xs ghost danger" onClick={() => confirmAndRun('Delete this result?', () => { track(`Deleted: ${r.name || r.kind}`); update((d) => (d.races = d.races.filter((x) => x.id !== r.id))) })}>Delete</button>
                </td>
              </tr>
            ))}
            {!sorted.length && (
              <tr>
                <td colSpan={6} className="muted">No races logged. Your first race or full simulation is the single most valuable data point for the model.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function RaceForm({ initial, onSave, onCancel }: { initial: RaceRecord; onSave: (r: RaceRecord) => void; onCancel: () => void }) {
  const [r, setR] = useState<RaceRecord>(initial)
  const set = (patch: Partial<RaceRecord>) => setR((x) => ({ ...x, ...patch }))
  const runSum = r.runSplitsSec.every((x) => x) ? (r.runSplitsSec as number[]).reduce((a, b) => a + b, 0) : null
  const stVals = STATION_IDS.map((id) => r.stationSplitsSec[id])
  const stSum = stVals.every((x) => x) ? (stVals as number[]).reduce((a, b) => a + b, 0) : null
  const impliedRox = runSum != null && stSum != null && r.totalSec > 0 ? r.totalSec - runSum - stSum : null
  const errors: string[] = []
  if (!(r.totalSec > 0)) errors.push('Total time is required.')
  if (impliedRox != null && impliedRox < 0) errors.push('Splits add up to more than the total time.')
  return (
    <div className="form-panel">
      <div className="form-grid">
        <label className="field"><span>Date</span><input className="input" type="date" value={r.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
        <label className="field"><span>Event</span><input className="input" value={r.name} placeholder="e.g. HYROX London" onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="field">
          <span>Type</span>
          <select className="input" value={r.kind} onChange={(e) => set({ kind: e.target.value as RaceRecord['kind'] })}>
            <option value="race">Official race</option>
            <option value="simulation">Full simulation</option>
          </select>
        </label>
        <label className="field">
          <span>Division</span>
          <select className="input" value={r.divisionId} onChange={(e) => set({ divisionId: e.target.value as RaceRecord['divisionId'] })}>
            {DIVISION_IDS.map((id) => <option key={id} value={id}>{DIVISIONS[id].name}</option>)}
          </select>
        </label>
        <label className="field"><span>Total time</span><TimeInput value={r.totalSec || null} allowEmpty placeholder="h:mm:ss" onChange={(v) => set({ totalSec: v ?? 0 })} /></label>
        <label className="field"><span>Roxzone total (optional)</span><TimeInput value={r.roxzoneSec} allowEmpty placeholder="optional" onChange={(v) => set({ roxzoneSec: v })} /></label>
      </div>
      <div className="splits">
        <span className="muted small">Run splits (optional)</span>
        <div className="split-inputs">
          {r.runSplitsSec.map((s, i) => (
            <label key={i} className="mini-field"><span>R{i + 1}</span><TimeInput value={s} allowEmpty placeholder="-" onChange={(v) => setR((x) => ({ ...x, runSplitsSec: x.runSplitsSec.map((y, j) => (j === i ? v : y)) }))} /></label>
          ))}
        </div>
        <span className="muted small">Station splits (optional)</span>
        <div className="split-inputs">
          {STATION_IDS.map((id) => (
            <label key={id} className="mini-field"><span>{STATION_META[id].short}</span><TimeInput value={r.stationSplitsSec[id] ?? null} allowEmpty placeholder="-" onChange={(v) => setR((x) => ({ ...x, stationSplitsSec: { ...x.stationSplitsSec, [id]: v } }))} /></label>
          ))}
        </div>
        {impliedRox != null && <p className="small muted">Implied Roxzone: {formatDuration(impliedRox)}</p>}
      </div>
      <label className="field"><span>Notes</span><textarea className="input" rows={2} value={r.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
      {errors.length > 0 && <p className="error small">{errors.join(' ')}</p>}
      <div className="row gap">
        <button className="btn primary" disabled={errors.length > 0} onClick={() => onSave(r)}>Save result</button>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

function ErgImportPanel({ onDone, track }: { onDone: () => void; track: (label: string) => void }) {
  const { data, update } = useStore()
  const [pieces, setPieces] = useState<(ErgPiece & { selected: boolean; dup: boolean })[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [fileName, setFileName] = useState('')
  const [machine, setMachine] = useState<StationId>('row')
  const [text, setText] = useState('')

  const load = (content: string, name: string, m: StationId) => {
    const { pieces: ps, warnings: w } = parseErgCSV(content, m)
    setPieces(ps.map((p) => ({ ...p, dup: isDuplicate(p, data.tests), selected: isUsefulPiece(p) && !isDuplicate(p, data.tests) })))
    setWarnings(w.slice(0, 5).concat(w.length > 5 ? [`...and ${w.length - 5} more`] : []))
    setFileName(name)
    setText(content)
  }
  const selected = pieces.filter((p) => p.selected && p.machine)

  return (
    <Card title="Import erg files" subtitle="Upload a CSV export of SkiErg / RowErg pieces (Concept2 Logbook export or any CSV with date, time and distance columns). Pieces become station tests; other distances are scaled to 1,000 m.">
      <div className="row gap wrap">
        <input type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) load(await f.text(), f.name, machine) }} />
        <label className="row gap small">
          If the file has no machine column, treat pieces as
          <select className="input" value={machine} onChange={(e) => { const m = e.target.value as StationId; setMachine(m); if (text) load(text, fileName, m) }}>
            <option value="row">RowErg</option>
            <option value="skierg">SkiErg</option>
          </select>
        </label>
      </div>
      {warnings.length > 0 && <ul className="plain small muted">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      {pieces.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="data-table compact">
              <thead><tr><th /><th>Date</th><th>Machine</th><th>Distance</th><th>Time</th><th>Pace /500 m</th><th>HR</th><th>Note</th></tr></thead>
              <tbody>
                {pieces.map((p, i) => (
                  <tr key={i}>
                    <td><input type="checkbox" checked={p.selected} disabled={!p.machine} aria-label="Import this piece" onChange={(e) => setPieces((ps) => ps.map((x, j) => (j === i ? { ...x, selected: e.target.checked } : x)))} /></td>
                    <td className="mono">{p.date}</td>
                    <td>{p.machineLabel}</td>
                    <td className="mono">{p.distanceM} m</td>
                    <td className="mono">{formatDuration(p.timeSec, { decimals: true })}</td>
                    <td className="mono">{formatDuration(p.timeSec / (p.distanceM / 500), { decimals: true })}</td>
                    <td className="mono">{p.avgHr ?? ''}</td>
                    <td className="small muted">{p.dup ? 'already imported' : !p.machine ? 'not a SkiErg/RowErg piece' : !isUsefulPiece(p) ? 'outside 500-2000 m' : p.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">The prediction uses your most recent piece per machine, so only tick maximal efforts you want to count as a test.</p>
          <div className="row gap">
            <button className="btn primary" disabled={!selected.length} onClick={() => { track(`Imported ${selected.length} erg piece(s)`); update((d) => d.tests.push(...selected.map((p) => pieceToTest(p, fileName)))); setPieces([]); onDone() }}>
              Import {selected.length} piece{selected.length === 1 ? '' : 's'}
            </button>
            <button className="btn ghost" onClick={() => setPieces([])}>Clear</button>
          </div>
        </>
      )}
      <Info>
        <strong>Best erg benchmarks for HYROX:</strong> a maximal 1,000 m SkiErg and a maximal 1,000 m row on separate days (damper 6, as in the race), plus a 2,000 m row every few months for aerobic power. Concept2 Logbook: Season / Profile → Export CSV.
      </Info>
    </Card>
  )
}

function ImpactBanner({ snap, onClose }: { snap: Snapshot; onClose: () => void }) {
  const { prediction, result, linked } = useStore()
  const predDelta = prediction.realistic.totals.totalSec - snap.predSec
  const calcDelta = result.totals.totalSec - snap.calcSec
  const changes: string[] = []
  if (Math.abs(prediction.running.freshPaceSec - snap.pace) >= 0.5) changes.push(`run pace ${formatPace(snap.pace)} → ${formatPace(prediction.running.freshPaceSec)}`)
  for (const id of STATION_IDS) {
    const now = prediction.stations[id].baseSec
    if (Math.abs(now - snap.stations[id]) >= 0.5) changes.push(`${STATION_META[id].name} ${formatDuration(snap.stations[id])} → ${formatDuration(now)}`)
  }
  const f = prediction.plan.athlete.fatigueSensitivity
  if (Math.abs(f - snap.fatigue) >= 0.01) changes.push(`fatigue sensitivity ${snap.fatigue.toFixed(2)}x → ${f.toFixed(2)}x`)
  return (
    <div className="impact" role="status">
      <div className="row gap wrap" style={{ justifyContent: 'space-between' }}>
        <strong>{snap.label}</strong>
        <button className="btn xs ghost" onClick={onClose} aria-label="Dismiss">×</button>
      </div>
      <div>
        Predicted finish {formatDuration(snap.predSec, { forceHours: true })} → <strong className="mono">{formatDuration(prediction.realistic.totals.totalSec, { forceHours: true })}</strong> <Delta sec={predDelta} />
        {' · '}
        {linked ? <>Race calculator {formatDuration(result.totals.totalSec, { forceHours: true })} <Delta sec={calcDelta} /> (linked, updated)</> : <span className="muted">Race calculator is on manual inputs, so it did not change. Link it on the calculator tab.</span>}
      </div>
      <div className="small muted">{changes.length ? `What changed: ${changes.join(' · ')}.` : 'No model input changed: this test is not the most recent of its kind, or it is a custom test the engine does not use.'}</div>
    </div>
  )
}
