import { useStore } from '../state/store'
import { Card } from '../components/ui'
import { AthleteProgress } from '../components/ProgressPanel'
import { STATION_META } from '../engine/standards'
import { testLabel } from '../engine/records'

const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Progress section: the predicted finish over time and the latest things logged. */
export function Progress({ goTo }: { goTo: (t: string) => void }) {
  const { data } = useStore()
  const recent = [...data.tests].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)
  return (
    <div className="stack">
      <AthleteProgress />
      <Card title="Recently logged" actions={<button className="btn xs primary" onClick={() => goTo('testing')}>Log training</button>}>
        <div>
          {recent.map((x) => (
            <div className="list-row" key={x.id}>
              <span>{testLabel(x, (id) => STATION_META[id].name)}{x.fit && <span className="muted small"> · watch file</span>}</span>
              <span className="muted small">{fmtDay(x.date)}</span>
            </div>
          ))}
          {!recent.length && <p className="muted small">Nothing logged yet.</p>}
        </div>
      </Card>
    </div>
  )
}
