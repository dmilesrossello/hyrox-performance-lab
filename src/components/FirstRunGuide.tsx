import { useState } from 'react'
import { useStore } from '../state/store'
import { clearExampleData, exampleDataState, guideSteps, readGuideDismissed, writeGuideDismissed } from './firstRun'

/** Small pill shown wherever the prediction appears while it still uses example tests. */
export function ExampleDataTag() {
  const { data } = useStore()
  if (!exampleDataState(data).usesExample) return null
  return <span className="example-tag" title="The prediction still uses example tests, not your own results.">Example data</span>
}

/** Clear notice that the numbers on screen come from example tests, with a way out. */
export function ExampleDataBanner({ goTo }: { goTo: (t: string) => void }) {
  const { data, update } = useStore()
  const s = exampleDataState(data)
  if (!s.usesExample) return null
  return (
    <div className="example-banner" role="status">
      <div>
        <strong>{s.onlyExample ? 'This prediction is built from example data.' : `Your prediction still includes ${s.exampleCount} example ${s.exampleCount === 1 ? 'test' : 'tests'}.`}</strong>
        <span className="muted">
          {!s.onlyExample
            ? ' Remove them so only your own results count.'
            : s.exampleCount
              ? ' The numbers below are a demo, not you. Add one of your own tests to make it yours.'
              : ' No results of yours yet, so the numbers below come from starting estimates. Add a test to make it yours.'}
        </span>
      </div>
      <div className="row gap wrap">
        {s.onlyExample && <button className="btn xs primary" onClick={() => goTo('testing')}>Add my first test</button>}
        {s.exampleCount > 0 && <button className="btn xs ghost" onClick={() => update(clearExampleData)}>Remove example tests</button>}
      </div>
    </div>
  )
}

/** Three-step guide for a new profile. Dismissible; hides itself once all steps are done. */
export function FirstRunGuide({ goTo }: { goTo: (t: string) => void }) {
  const { data } = useStore()
  const [dismissed, setDismissed] = useState(readGuideDismissed)
  const steps = guideSteps(data)
  const next = steps.find((s) => !s.done)
  if (dismissed || !next) return null
  const hide = () => {
    writeGuideDismissed(true)
    setDismissed(true)
  }
  return (
    <section className="guide" aria-label="Getting started">
      <header className="guide-head">
        <div>
          <h2>Get started</h2>
          <p className="muted small">Three steps from example numbers to your own race prediction.</p>
        </div>
        <button className="btn xs ghost" onClick={hide} aria-label="Dismiss the getting started guide">Dismiss</button>
      </header>
      <ol className="guide-steps">
        {steps.map((s, i) => (
          <li key={s.id} className={`guide-step ${s.done ? 'done' : ''} ${s === next ? 'next' : ''}`}>
            <span className="guide-num" aria-hidden>{s.done ? '✓' : i + 1}</span>
            <div className="guide-body">
              <strong>{s.title}</strong>
              <p className="muted small">{s.text}</p>
              {!s.done && (
                <button className={`btn xs ${s === next ? 'primary' : 'ghost'}`} onClick={() => (s.anchor ? document.getElementById(s.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : goTo(s.page))}>{s.action}</button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
