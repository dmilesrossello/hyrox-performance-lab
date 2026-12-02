import { useEffect, useState, type ReactNode } from 'react'
import { StoreProvider, useStore } from './state/store'
import { Overview } from './views/Overview'
import { Calculator } from './views/Calculator'
import { Testing } from './views/Testing'
import { Prediction } from './views/Prediction'
import { Scenarios } from './views/Scenarios'
import { Analytics } from './views/Analytics'
import { Target } from './views/Target'
import { Benchmarks } from './views/Benchmarks'
import { DataSettings } from './views/DataSettings'
import { Team } from './views/Team'
import { WhitePaper } from './whitepaper/WhitePaper'
import { Accuracy } from './views/Accuracy'
import { Architecture } from './views/Architecture'
import { formatDuration } from './engine/time'
import { TEAM_ID } from './storage/schema'
import { ExampleDataTag } from './components/FirstRunGuide'

const I = (d: string) => (
  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
)

interface Page { id: string; label: string; title: string; sub: string; icon: ReactNode }
const GROUPS: { label: string; pages: Page[] }[] = [
  {
    label: 'Race',
    pages: [
      { id: 'overview', label: 'Overview', title: 'Overview', sub: 'Your predicted race at a glance.', icon: I('M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z') },
      { id: 'calculator', label: 'Race plan', title: 'Race plan', sub: 'Every segment of the race, editable. Linked to your tests by default.', icon: I('M4 6h16M4 12h16M4 18h10') },
      { id: 'prediction', label: 'Prediction', title: 'Prediction', sub: 'The range of likely finish times and how it was built.', icon: I('M3 17l6-6 4 4 8-8M15 7h6v6') },
    ],
  },
  {
    label: 'Train',
    pages: [
      { id: 'testing', label: 'Tests & uploads', title: 'Tests & uploads', sub: 'Log tests, races, watch files and erg pieces. Each one updates the prediction.', icon: I('M12 3v18M5 8h14M7 16h10') },
      { id: 'target', label: 'Target', title: 'Target', sub: 'What it takes to hit a finish time.', icon: I('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z') },
      { id: 'scenarios', label: 'Scenarios', title: 'Scenarios', sub: 'Save race plans and compare them.', icon: I('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01') },
    ],
  },
  {
    label: 'Insights',
    pages: [
      { id: 'analytics', label: 'Analytics', title: 'Analytics', sub: 'Fatigue, weaknesses and where time is won.', icon: I('M4 20V10M10 20V4M16 20v-7M22 20H2') },
      { id: 'accuracy', label: 'Accuracy', title: 'Prediction accuracy', sub: 'Saved predictions compared with real results.', icon: I('M20 6 9 17l-5-5') },
      { id: 'whitepaper', label: 'White paper', title: 'White paper', sub: 'How every number is calculated, with your own data.', icon: I('M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6') },
      { id: 'system', label: 'System map', title: 'System map', sub: 'How every part of the app connects, from your data to the prediction.', icon: I('M5 5h5v5H5zM14 14h5v5h-5zM14 5h5v5h-5zM10 7.5h4M16.5 10v4') },
      { id: 'benchmarks', label: 'Benchmarks', title: 'Benchmarks', sub: 'Reference times with their sources.', icon: I('M5 21V5l7-2 7 2v16l-7-2z') },
      { id: 'data', label: 'Settings', title: 'Settings & data', sub: 'Profile, export and model assumptions.', icon: I('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12h2M3 12h2M12 3v2M12 19v2') },
    ],
  },
]
const PAGES = GROUPS.flatMap((g) => g.pages)

function readHash(): string {
  const h = window.location.hash.replace('#', '')
  return PAGES.some((t) => t.id === h) ? h : 'overview'
}

function Shell() {
  const [tab, setTab] = useState(readHash)
  const { prediction, athletes, workspace, setActive, isTeam } = useStore()
  useEffect(() => {
    const on = () => setTab(readHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const goTo = (t: string) => {
    window.location.hash = t
    setTab(t)
    window.scrollTo({ top: 0 })
  }
  const page = PAGES.find((p) => p.id === tab) ?? PAGES[0]
  const active = athletes.find((a) => a.id === workspace.activeId)

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <div className="logo" aria-hidden>
            <svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 18 L9 6 L13 14 L16 9 L21 18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" /></svg>
          </div>
          <div>
            <div className="brand-name">HYROX PERFORMANCE LAB</div>
            <div className="brand-tag">Predict your race. Find your next level.</div>
          </div>
        </div>

        <div className="side-section">
          <div className="side-label">Profiles</div>
          <div className="side-list profiles">
            {athletes.map((a) => (
              <button key={a.id} className={`side-item ${workspace.activeId === a.id ? 'on' : ''}`} onClick={() => setActive(a.id)}>
                <span className="avatar">{a.name.slice(0, 1).toUpperCase()}</span>
                {a.name}
              </button>
            ))}
            <button className={`side-item ${isTeam ? 'on' : ''}`} onClick={() => setActive(TEAM_ID)}>
              <span className="avatar team">{workspace.team.name.slice(0, 1).toUpperCase()}</span>
              {workspace.team.name}
              <span className="meta">team</span>
            </button>
          </div>
        </div>

        {!isTeam &&
          GROUPS.map((g) => (
            <div className="side-section nav" key={g.label}>
              <div className="side-label">{g.label}</div>
              <div className="side-list">
                {g.pages.map((p) => (
                  <button key={p.id} className={`side-item ${tab === p.id ? 'on' : ''}`} aria-current={tab === p.id ? 'page' : undefined} onClick={() => goTo(p.id)}>
                    {p.icon}
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        {!isTeam && (
          <nav className="mobile-nav" aria-label="Sections">
            {PAGES.map((p) => (
              <button key={p.id} className={tab === p.id ? 'on' : ''} onClick={() => goTo(p.id)}>{p.label}</button>
            ))}
          </nav>
        )}
        <div className="side-foot">Independent tool, not affiliated with HYROX. Data stays in your browser.</div>
      </aside>

      <main className="main">
        {isTeam ? (
          <>
            <header className="page-head">
              <div>
                <h1>{workspace.team.name}</h1>
                <p>Doubles prediction built from both partners' own tests.</p>
              </div>
            </header>
            <Team />
          </>
        ) : (
          <>
            <header className="page-head">
              <div>
                <h1>{page.title}</h1>
                <p>{active?.name ? `${active.name} · ` : ''}{page.sub}</p>
              </div>
              {tab !== 'overview' && (
                <div className="head-kpi">
                  <div><span className="muted small">Predicted</span><strong>{formatDuration(prediction.realistic.totals.totalSec, { forceHours: true })}</strong><ExampleDataTag /></div>
                </div>
              )}
            </header>
            {tab === 'overview' && <Overview goTo={goTo} />}
            {tab === 'calculator' && <Calculator />}
            {tab === 'testing' && <Testing />}
            {tab === 'prediction' && <Prediction goTo={goTo} />}
            {tab === 'scenarios' && <Scenarios goTo={goTo} />}
            {tab === 'analytics' && <Analytics />}
            {tab === 'target' && <Target />}
            {tab === 'whitepaper' && <WhitePaper />}
            {tab === 'accuracy' && <Accuracy />}
            {tab === 'system' && <Architecture />}
            {tab === 'benchmarks' && <Benchmarks />}
            {tab === 'data' && <DataSettings />}
          </>
        )}
      </main>
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}
