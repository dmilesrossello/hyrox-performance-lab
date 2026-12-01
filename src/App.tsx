import { useEffect, useState } from 'react'
import { StoreProvider, useStore } from './state/store'
import { Calculator } from './views/Calculator'
import { Testing } from './views/Testing'
import { Prediction } from './views/Prediction'
import { Scenarios } from './views/Scenarios'
import { Analytics } from './views/Analytics'
import { Target } from './views/Target'
import { Benchmarks } from './views/Benchmarks'
import { DataSettings } from './views/DataSettings'
import { formatDuration } from './engine/time'

const TABS = [
  { id: 'calculator', label: 'Race Calculator' },
  { id: 'testing', label: 'Testing' },
  { id: 'prediction', label: 'Prediction' },
  { id: 'scenarios', label: 'Scenarios' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'target', label: 'Target' },
  { id: 'benchmarks', label: 'Benchmarks' },
  { id: 'data', label: 'Data & Model' },
] as const

function readHash(): string {
  const h = window.location.hash.replace('#', '')
  return TABS.some((t) => t.id === h) ? h : 'calculator'
}

function Shell() {
  const [tab, setTab] = useState(readHash)
  const { result, prediction } = useStore()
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
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo" aria-hidden>
            <svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 18 L9 6 L13 14 L16 9 L21 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" /></svg>
          </div>
          <div>
            <div className="brand-name">HYROX PERFORMANCE LAB</div>
            <div className="brand-tag">Understand your fitness. Predict your race. Find your next level.</div>
          </div>
        </div>
        <div className="topbar-stats">
          <div><span className="muted small">Calculator</span><strong className="mono">{formatDuration(result.totals.totalSec, { forceHours: true })}</strong></div>
          <div><span className="muted small">Predicted</span><strong className="mono">{formatDuration(prediction.realistic.totals.totalSec, { forceHours: true })}</strong></div>
        </div>
      </header>
      <nav className="tabs" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => goTo(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <main className="content">
        {tab === 'calculator' && <Calculator />}
        {tab === 'testing' && <Testing />}
        {tab === 'prediction' && <Prediction goTo={goTo} />}
        {tab === 'scenarios' && <Scenarios goTo={goTo} />}
        {tab === 'analytics' && <Analytics />}
        {tab === 'target' && <Target />}
        {tab === 'benchmarks' && <Benchmarks />}
        {tab === 'data' && <DataSettings />}
      </main>
      <footer className="footer small muted">
        Independent tool, not affiliated with HYROX. Predictions are model estimates with stated assumptions. Data stays in your browser.
      </footer>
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
