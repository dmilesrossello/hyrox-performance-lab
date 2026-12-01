import { useMemo, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { Badge, Card, NumInput, Segmented, Stat, TimeInput } from './ui'
import { formatDuration, formatPace } from '../engine/time'
import { STATION_IDS, STATION_META } from '../engine/standards'
import { roxzoneMovePace } from '../engine/race'
import { SPAIN_VENUES, applyVenue, roxzoneReferenceFor, validateVenues, GENERIC_ROXZONE_M_PER_STATION, ROXZONE_REFERENCE, type Venue } from '../engine/venues'
import type { RoxzoneInput } from '../engine/model'
import { download } from '../storage/export'

export function useVenues(): Venue[] {
  const { data } = useStore()
  return useMemo(() => {
    const custom = new Map(data.venues.map((v) => [v.id, v]))
    const merged = SPAIN_VENUES.map((v) => custom.get(v.id) ?? v)
    for (const v of data.venues) if (!SPAIN_VENUES.some((b) => b.id === v.id)) merged.push(v)
    return merged
  }, [data.venues])
}

const STATUS_LABEL: Record<Venue['status'], string> = { measured: 'your measurement', shared: 'shared / imported', estimate: 'estimate', 'not-published': 'not published: generic estimate' }

export function RoxzonePanel() {
  const { data, update, result } = useStore()
  const venues = useVenues()
  const rox = data.activePlan.roxzone
  const venue = venues.find((v) => v.id === rox.venueId) ?? null
  const file = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const ref = roxzoneReferenceFor(result.totals.totalSec)

  /** Roxzone edits apply to the calculator and to the prediction engine's inputs. */
  const setRox = (fn: (r: RoxzoneInput) => void) =>
    update((d) => {
      fn(d.activePlan.roxzone)
      d.manual.roxzone = structuredClone(d.activePlan.roxzone)
    })

  const saveToVenue = () => {
    if (!venue) return
    update((d) => {
      const v: Venue = { ...venue, roxzoneM: [...rox.distancePerStationM], status: 'measured', builtIn: false }
      d.venues = [...d.venues.filter((x) => x.id !== v.id), v]
    })
  }

  const newVenue = () => {
    const name = window.prompt('Venue name (e.g. HYROX Madrid 2027 Hall 9)')
    if (!name) return
    const v: Venue = { id: `custom-${Date.now().toString(36)}`, name, city: '', country: '', season: '', dates: '', location: '', roxzoneM: [...rox.distancePerStationM], status: 'measured', notes: '', sourceUrl: '' }
    update((d) => {
      d.venues.push(v)
      d.activePlan.roxzone = applyVenue(d.activePlan.roxzone, v)
      d.manual.roxzone = structuredClone(d.activePlan.roxzone)
    })
  }

  return (
    <Card
      title="Roxzone & venue"
      subtitle="The Roxzone changes with every venue. Pick an event and enter its metres, or enter times directly."
      actions={<Segmented value={rox.mode} onChange={(m) => setRox((r) => (r.mode = m))} options={[{ value: 'distance', label: 'Venue distance' }, { value: 'time', label: 'Direct times' }]} />}
    >
      {rox.mode === 'distance' ? (
        <>
          <div className="row gap wrap">
            <label className="field grow">
              <span>Event / venue</span>
              <select
                className="input"
                value={rox.venueId ?? ''}
                onChange={(e) => {
                  const v = venues.find((x) => x.id === e.target.value)
                  if (v) update((d) => { d.activePlan.roxzone = applyVenue(d.activePlan.roxzone, v); d.manual.roxzone = structuredClone(d.activePlan.roxzone) })
                  else setRox((r) => (r.venueId = null))
                }}
              >
                <option value="">Custom (no venue)</option>
                <optgroup label="Spain 26/27">
                  {venues.filter((v) => v.country === 'Spain').map((v) => <option key={v.id} value={v.id}>{v.name} · {v.dates}</option>)}
                </optgroup>
                {venues.some((v) => v.country !== 'Spain') && (
                  <optgroup label="Your venues">
                    {venues.filter((v) => v.country !== 'Spain').map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </optgroup>
                )}
              </select>
            </label>
            <button className="btn xs ghost" onClick={newVenue}>+ New venue</button>
            {venue && <button className="btn xs" onClick={saveToVenue} title="Store these metres in the venue profile">Save metres to {venue.city || venue.name}</button>}
          </div>
          {venue && (
            <p className="small muted">
              <Badge tone={venue.status === 'measured' || venue.status === 'shared' ? 'good' : 'warn'}>{STATUS_LABEL[venue.status]}</Badge> {venue.location && `${venue.location}. `}{venue.notes}
              {venue.sourceUrl && <> <a href={venue.sourceUrl} target="_blank" rel="noreferrer">source</a></>}
            </p>
          )}
          <div className="rox-metres">
            {STATION_IDS.map((id, i) => (
              <label key={id} className="mini-field">
                <span>{STATION_META[id].short}</span>
                <NumInput value={rox.distancePerStationM[i] ?? 0} min={0} max={999} step={5} suffix="m" label={`${STATION_META[id].name} Roxzone metres`} onChange={(v) => setRox((r) => (r.distancePerStationM[i] = v ?? 0))} />
              </label>
            ))}
            <label className="mini-field">
              <span>Set all</span>
              <NumInput value={null} allowEmpty min={0} max={999} step={5} suffix="m" label="Set all stations' Roxzone metres" onChange={(v) => v != null && setRox((r) => (r.distancePerStationM = Array(8).fill(v)))} />
            </label>
          </div>
          <div className="rox-grid">
            <label className="field">
              <span>Roxzone pace (/km)</span>
              <TimeInput value={rox.movePaceSecPerKm} allowEmpty placeholder={`auto ${formatDuration(roxzoneMovePace(data.activePlan))}`} min={120} onChange={(v) => setRox((r) => (r.movePaceSecPerKm = v))} />
              <span className="muted small">Empty = run pace + {data.activePlan.model.roxzonePacePenaltyPct}%</span>
            </label>
            <label className="field">
              <span>Set-up per station</span>
              <TimeInput value={rox.transitionSec} onChange={(v) => setRox((r) => (r.transitionSec = v ?? 0))} />
            </label>
            <label className="field">
              <span>Congestion (total)</span>
              <TimeInput value={rox.congestionSec} onChange={(v) => setRox((r) => (r.congestionSec = v ?? 0))} />
            </label>
            <Stat label="Roxzone distance" value={`${Math.round(rox.distancePerStationM.reduce((a, b) => a + b, 0))} m`} sub={`at ${formatPace(roxzoneMovePace(data.activePlan))}`} />
            <Stat label="Roxzone total" value={formatDuration(result.totals.roxzoneSec)} />
          </div>
        </>
      ) : (
        <div className="rox-grid">
          <label className="field"><span>Entry (per station)</span><TimeInput value={rox.entrySec} onChange={(v) => setRox((r) => (r.entrySec = v ?? 0))} /></label>
          <label className="field"><span>Exit (per station)</span><TimeInput value={rox.exitSec} onChange={(v) => setRox((r) => (r.exitSec = v ?? 0))} /></label>
          <label className="field"><span>Transition (per station)</span><TimeInput value={rox.transitionSec} onChange={(v) => setRox((r) => (r.transitionSec = v ?? 0))} /></label>
          <label className="field"><span>Congestion (total)</span><TimeInput value={rox.congestionSec} onChange={(v) => setRox((r) => (r.congestionSec = v ?? 0))} /></label>
          <Stat label="Per station" value={formatDuration(result.roxzonePerStationSec)} />
          <Stat label="Roxzone total" value={formatDuration(result.totals.roxzoneSec)} />
        </div>
      )}
      <p className="small muted">
        Reference: athletes finishing {ref.label} averaged {formatDuration(ref.roxzoneSec)} of Roxzone ({ROXZONE_REFERENCE.source}, <a href={ROXZONE_REFERENCE.url} target="_blank" rel="noreferrer">third-party</a>; one non-Spanish venue, context only). Generic default {GENERIC_ROXZONE_M_PER_STATION} m per station comes from a ~760 m whole-race estimate.
      </p>
      <div className="row gap wrap">
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          try {
            const vs = validateVenues(JSON.parse(await f.text()))
            update((d) => { const ids = new Set(vs.map((v) => v.id)); d.venues = [...d.venues.filter((v) => !ids.has(v.id)), ...vs] })
            setErr(`Imported ${vs.length} venue(s).`)
          } catch (x) { setErr((x as Error).message) }
          e.target.value = ''
        }} />
        <button className="btn xs ghost" onClick={() => file.current?.click()}>Import venues (JSON)</button>
        <button className="btn xs ghost" onClick={() => download('hyrox-venues.json', JSON.stringify({ venues }, null, 2), 'application/json')}>Export venues</button>
        {err && <span className="small">{err}</span>}
      </div>
    </Card>
  )
}
