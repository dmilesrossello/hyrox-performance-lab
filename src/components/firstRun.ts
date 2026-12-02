/**
 * First-run guide and example-data detection. Pure helpers (no React) so they can be unit tested.
 */
import { EXAMPLE_NOTE, type AppData } from '../storage/schema'
import type { TestRecord } from '../engine/records'

/** True for a test that came with the app as an example, not one the athlete logged. */
export function isExampleTest(t: Pick<TestRecord, 'notes'>): boolean {
  return t.notes === EXAMPLE_NOTE
}

export interface ExampleDataState {
  /** Example tests still in the athlete's data. */
  exampleCount: number
  /** Tests the athlete logged or uploaded. */
  ownCount: number
  /** Nothing of the athlete's own yet (no own test, no race): every input is an example or a starting estimate. */
  onlyExample: boolean
  /** The prediction is not purely the athlete's: example tests remain, or there is no own data at all. */
  usesExample: boolean
}

export function exampleDataState(data: Pick<AppData, 'tests' | 'races'>): ExampleDataState {
  const exampleCount = data.tests.filter(isExampleTest).length
  const ownCount = data.tests.length - exampleCount
  const onlyExample = ownCount === 0 && data.races.length === 0
  return { exampleCount, ownCount, onlyExample, usesExample: exampleCount > 0 || onlyExample }
}

/**
 * Remove the example tests. When the athlete has nothing of their own yet, the automatic prediction
 * snapshots were all made from example data too, so they go as well (they would skew the accuracy
 * study). Snapshots saved by hand are always kept.
 */
export function clearExampleData(draft: AppData): void {
  const { onlyExample } = exampleDataState(draft)
  draft.tests = draft.tests.filter((t) => !isExampleTest(t))
  if (onlyExample) draft.predictions = draft.predictions.filter((s) => !s.auto)
}

export type GuideStepId = 'tests' | 'prediction' | 'progress'

export interface GuideStep {
  id: GuideStepId
  title: string
  text: string
  /** Page the step's button opens. */
  page: string
  /** Element on that page to scroll to (by id). */
  anchor?: string
  action: string
  done: boolean
}

/** The three first-run steps, with progress taken from the athlete's own data. */
export function guideSteps(data: Pick<AppData, 'tests' | 'races'>): GuideStep[] {
  const s = exampleDataState(data)
  const hasOwn = !s.onlyExample
  return [
    {
      id: 'tests',
      title: 'Add your tests',
      text: 'Type in a run time trial or station test, or upload a watch file (.fit) from Garmin, COROS and others.',
      page: 'testing',
      action: 'Add a test',
      done: hasOwn,
    },
    {
      id: 'prediction',
      title: 'See your prediction',
      text: 'Your finish time and likely range update as soon as a test is saved, with every segment explained.',
      page: 'prediction',
      action: 'Open prediction',
      done: hasOwn && s.exampleCount === 0,
    },
    {
      id: 'progress',
      title: 'Track progress',
      text: 'Keep logging tests as you train. From the second day with your own data, the Progress card below shows how your predicted finish moves.',
      page: 'overview',
      anchor: 'progress',
      action: 'See progress',
      done: ownDays(data) >= 2,
    },
  ]
}

/** Distinct days with the athlete's own tests or races (the progress line needs two). */
export function ownDays(data: Pick<AppData, 'tests' | 'races'>): number {
  return new Set([...data.tests.filter((t) => !isExampleTest(t)).map((t) => t.date), ...data.races.map((r) => r.date)]).size
}

const DISMISS_KEY = 'hpl.firstRunGuide.dismissed'

/** Per-browser convenience: losing it only means the guide shows again. */
export function readGuideDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function writeGuideDismissed(dismissed: boolean): void {
  try {
    if (dismissed) window.localStorage.setItem(DISMISS_KEY, '1')
    else window.localStorage.removeItem(DISMISS_KEY)
  } catch {
    /* storage blocked: the guide simply shows again next time */
  }
}
