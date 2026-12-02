import { useEffect, useRef, useState, type ReactNode } from 'react'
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
import { Progress } from './views/Progress'
import { formatDuration } from './engine/time'
import { TEAM_ID } from './storage/schema'
import { ExampleDataTag } from './components/FirstRunGuide'

const I = (d: string) => (
  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
)

interface Page { id: string; label: string; title: string; sub: string }
interface Section { id: string; label: string; icon: ReactNode; pages: Page[] }

/**
 * Four sections, each with a few tabs. Page ids are unchanged from the old eleven-page sidebar,
 * so links such as #testing or #calculator keep working.
 */
const SECTIONS: Section[] = [
  {
    id: 'race',
    label: 'Race',
    icon: I('M3 17l6-6 4 4 8-8M15 7h6v6'),
    pages: [
      { id: 'overview', label: 'Summary', title: 'Race summary', sub: 'Your predicted race at a glance.' },
      { id: 'calculator', label: 'Race plan', title: 'Race plan', sub: 'Every segment of the race, editable. Linked to your tests by default.' },
      { id: 'prediction', label: 'Likely range', title: 'Likely range', sub: 'The spread of finish times and how the prediction was built.' },
    ],
  },
  {
    id: 'train',
    label: 'Train',
    icon: I('M12 3v18M5 8h14M7 16h10'),
    pages: [
      { id: 'testing', label: 'Log', title: 'Log training', sub: 'Tests, races, watch files and erg pieces. Each one updates the prediction.' },
      { id: 'target', label: 'Target', title: 'Target', sub: 'What it takes to hit a finish time.' },
      { id: 'analytics', label: 'Where to gain', title: 'Where to gain', sub: 'Fatigue, weaknesses and where time is won.' },
      { id: 'scenarios', label: 'Scenarios', title: 'Scenarios', sub: 'Save race plans and compare them.' },
    ],
  },
  {
    id: 'progress',
    label: 'Progress',
    icon: I('M4 20V10M10 20V4M16 20v-7M22 20H2'),
    pages: [
      { id: 'progress', label: 'Over time', title: 'Progress', sub: 'How your predicted finish moves as you log training.' },
      { id: 'accuracy', label: 'Accuracy', title: 'Prediction accuracy', sub: 'Saved predictions compared with real results.' },
    ],
  },
  {
    id: 'method',
    label: 'Method',
    icon: I('M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6'),
    pages: [
      { id: 'whitepaper', label: 'White paper', title: 'White paper', sub: 'How every number is calculated, with your own data.' },
      { id: 'benchmarks', label: 'Benchmarks', title: 'Benchmarks', sub: 'Reference times with their sources.' },
      { id: 'system', label: 'System map', title: 'System map', sub: 'How every part of the app connects, from your data to the prediction.' },
      { id: 'data', label: 'Data & settings', title: 'Data & settings', sub: 'Profile, export and model assumptions.' },
    ],
  },
]
const PAGES = SECTIONS.flatMap((s) => s.pages)
const sectionOf = (pageId: string) => SECTIONS.find((s) => s.pages.some((p) => p.id === pageId)) ?? SECTIONS[0]

function readHash(): string {
  const h = window.location.hash.replace('#', '')
  return PAGES.some((t) => t.id === h) ? h : 'overview'
}

function Shell() {
  const [tab, setTab] = useState(readHash)
  const { prediction, athletes, workspace, setActive, isTeam } = useStore()
  const lastAthlete = useRef(isTeam ? athletes[0]?.id : workspace.activeId)
  useEffect(() => {
    if (!isTeam) lastAthlete.current = workspace.activeId
  }, [isTeam, workspace.activeId])
  useEffect(() => {
    const on = () => setTab(readHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const goTo = (t: string) => {
    if (isTeam && lastAthlete.current) setActive(lastAthlete.current)
    window.location.hash = t
    setTab(t)
    window.scrollTo({ top: 0 })
  }
  const page = PAGES.find((p) => p.id === tab) ?? PAGES[0]
  const section = sectionOf(page.id)
  const active = athletes.find((a) => a.id === workspace.activeId)
  const openSection = (s: Section) => goTo(s.pages[0].id)

  const sectionButtons = (cls: string) =>
    SECTIONS.map((s) => {
      const on = !isTeam && s.id === section.id
      return (
        <button key={s.id} className={`${cls} ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => openSection(s)}>
          {s.icon}
          <span>{s.label}</span>
        </button>
      )
    })

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-in">
          <button className="brand" onClick={() => goTo('overview')} aria-label="HYROX Performance Lab, race summary">
            <span className="logo" aria-hidden>
              <svg viewBox="0 0 24 24" width="16" height="16"><path d="M3 18 L9 6 L13 14 L16 9 L21 18" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" /></svg>
            </span>
            <span className="brand-name">Performance Lab</span>
          </button>

          <nav className="sections" aria-label="Sections">{sectionButtons('sec-btn')}</nav>

          <div className="topbar-right">
            {!isTeam && (
              <div className="pred-chip" title="Realistic predicted finish">
                <span>Predicted</span>
                <strong>{formatDuration(prediction.realistic.totals.totalSec, { forceHours: true })}</strong>
                <ExampleDataTag />
              </div>
            )}
            <div className="who" role="tablist" aria-label="Profile">
              {athletes.map((a) => (
                <button key={a.id} role="tab" aria-selected={workspace.activeId === a.id} className={workspace.activeId === a.id ? 'on' : ''} onClick={() => setActive(a.id)}>
                  {a.name}
                </button>
              ))}
              <button role="tab" aria-selected={isTeam} className={`team ${isTeam ? 'on' : ''}`} onClick={() => setActive(TEAM_ID)}>
                {workspace.team.name}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="main">
        {isTeam ? (
          <>
            <header className="page-head">
              <div className="eyebrow">Doubles team</div>
              <h1>{workspace.team.name}</h1>
              <p>Doubles prediction built from both partners' own tests.</p>
            </header>
            <Team />
          </>
        ) : (
          <>
            {section.pages.length > 1 && (
              <nav className="subtabs" aria-label={`${section.label} pages`}>
                {section.pages.map((p) => (
                  <button key={p.id} className={tab === p.id ? 'on' : ''} aria-current={tab === p.id ? 'page' : undefined} onClick={() => goTo(p.id)}>{p.label}</button>
                ))}
              </nav>
            )}
            {tab !== 'overview' && (
              <header className="page-head">
                <h1>{page.title}</h1>
                <p>{active?.name ? `${active.name} · ` : ''}{page.sub}</p>
              </header>
            )}
            {tab === 'overview' && <Overview goTo={goTo} />}
            {tab === 'calculator' && <Calculator />}
            {tab === 'testing' && <Testing />}
            {tab === 'prediction' && <Prediction goTo={goTo} />}
            {tab === 'scenarios' && <Scenarios goTo={goTo} />}
            {tab === 'analytics' && <Analytics />}
            {tab === 'target' && <Target />}
            {tab === 'progress' && <Progress goTo={goTo} />}
            {tab === 'whitepaper' && <WhitePaper />}
            {tab === 'accuracy' && <Accuracy />}
            {tab === 'system' && <Architecture />}
            {tab === 'benchmarks' && <Benchmarks />}
            {tab === 'data' && <DataSettings />}
          </>
        )}
        <footer className="foot">Independent tool, not affiliated with HYROX. Your data stays in this browser.</footer>
      </main>

      <nav className="bottom-nav" aria-label="Sections">{sectionButtons('bn-btn')}</nav>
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
