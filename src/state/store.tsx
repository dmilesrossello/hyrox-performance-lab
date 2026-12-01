/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LocalStorageRepository, type DataRepository } from '../storage/repository'
import { athleteData, TEAM_ID, type AppData, type Workspace } from '../storage/schema'
import { createPlan, linkPlanToPrediction } from '../engine/plan'
import { predict, type PredictionResult } from '../engine/prediction'
import { evaluateRace, type RaceResult } from '../engine/race'
import { BUILTIN_DATASET, mergeDatasets, type BenchmarkDataset } from '../engine/benchmarks'
import type { RacePlan } from '../engine/model'

export interface AthleteRef {
  id: string
  name: string
}

interface Store {
  workspace: Workspace
  /** Update workspace-level fields (team settings, athlete list). Athlete data: use `update`. */
  updateWorkspace: (fn: (draft: Workspace) => void) => void
  /** Switch athlete, or 'team'. */
  setActive: (id: string) => void
  athletes: AthleteRef[]
  isTeam: boolean
  /** Id of the athlete whose data `data` holds. */
  athleteId: string
  addAthlete: (name: string) => void
  data: AppData
  /** Immutable update: receives a draft clone, mutate it freely. */
  update: (fn: (draft: AppData) => void) => void
  replace: (data: AppData) => void
  /** Effective calculator plan (linked to tests unless the athlete unlinked it). */
  plan: RacePlan
  linked: boolean
  /** Edit fitness inputs of the calculator: unlinks it from tests first, keeping current values. */
  editFitness: (fn: (plan: RacePlan) => void) => void
  /** Live evaluation of the calculator plan. */
  result: RaceResult
  /** Prediction from tests + races. */
  prediction: PredictionResult
  /** Built-in + imported benchmarks. */
  benchmarks: BenchmarkDataset
  /** Plan used as input to the prediction engine (division + manual estimates). */
  predictionBasePlan: RacePlan
}

const Ctx = createContext<Store | null>(null)

export function predictionBase(data: AppData): RacePlan {
  const p = createPlan(data.activePlan.division.id, {
    runPaceSec: data.manual.runPaceSec,
    stationBases: data.manual.stationBases,
    roxzone: data.manual.roxzone,
  })
  // keep the athlete's edited standards and model assumptions
  p.division = structuredClone(data.activePlan.division)
  p.model = structuredClone(data.activePlan.model)
  for (const id of Object.keys(p.stations) as (keyof typeof p.stations)[]) {
    p.stations[id].loadKg = p.division.stations[id].loadKg
    p.stations[id].quantity = p.division.stations[id].quantity
  }
  return p
}

/** Prediction for one athlete's data (pure; also used for the team view). */
export function athletePrediction(data: AppData, base: RacePlan = predictionBase(data)): PredictionResult {
  return predict(base, data.tests, data.races, {
    useCalibration: data.settings.useCalibration,
    monteCarloRuns: 300,
    seed: 42,
    asOf: new Date().toISOString().slice(0, 10),
  })
}

export function StoreProvider({ children, repository }: { children: ReactNode; repository?: DataRepository }) {
  const repo = useMemo(() => repository ?? new LocalStorageRepository(), [repository])
  const [workspace, setWorkspace] = useState<Workspace>(() => repo.load())
  const saveTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => repo.save(workspace), 250)
    return () => window.clearTimeout(saveTimer.current)
  }, [workspace, repo])

  const isTeam = workspace.activeId === TEAM_ID
  const athleteId = isTeam ? workspace.team.memberIds[0] : workspace.activeId
  const data = (workspace.athletes.find((a) => a.id === athleteId) ?? workspace.athletes[0]).data

  /** Only the active athlete's data is cloned, so other athletes keep their identity (and memoised predictions). */
  const update = useCallback(
    (fn: (draft: AppData) => void) => {
      setWorkspace((prev) => {
        const id = prev.activeId === TEAM_ID ? prev.team.memberIds[0] : prev.activeId
        return {
          ...prev,
          athletes: prev.athletes.map((a) => {
            if (a.id !== id) return a
            const draft = structuredClone(a.data)
            fn(draft)
            return { ...a, data: draft }
          }),
        }
      })
    },
    [],
  )
  const setData = useCallback((d: AppData) => update((draft) => Object.assign(draft, structuredClone(d))), [update])
  const updateWorkspace = useCallback((fn: (draft: Workspace) => void) => {
    setWorkspace((prev) => {
      const draft = { ...prev, team: structuredClone(prev.team), athletes: [...prev.athletes] }
      fn(draft)
      return draft
    })
  }, [])
  const setActive = useCallback((id: string) => updateWorkspace((w) => (w.activeId = id)), [updateWorkspace])
  const addAthlete = useCallback(
    (name: string) =>
      updateWorkspace((w) => {
        const id = `ath_${Date.now().toString(36)}`
        w.athletes.push({ id, data: athleteData(name) })
        w.activeId = id
      }),
    [updateWorkspace],
  )
  const athletes = useMemo(() => workspace.athletes.map((a) => ({ id: a.id, name: a.data.profile.name || a.id })), [workspace.athletes])

  // Only recompute the prediction when its inputs change (not on every calculator slider move).
  const predKey = JSON.stringify([data.activePlan.division, data.activePlan.model, data.manual])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const predictionBasePlan = useMemo(() => predictionBase(data), [predKey])
  const prediction = useMemo(
    () => athletePrediction(data, predictionBasePlan),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [predictionBasePlan, data.tests, data.races, data.settings.useCalibration],
  )
  const linked = data.settings.linkCalculator
  const plan = useMemo(() => (linked ? linkPlanToPrediction(data.activePlan, prediction.plan) : data.activePlan), [linked, data.activePlan, prediction.plan])
  const result = useMemo(() => evaluateRace(plan), [plan])
  const editFitness = useCallback(
    (fn: (p: RacePlan) => void) =>
      update((d) => {
        if (d.settings.linkCalculator) {
          d.activePlan = structuredClone(plan)
          d.settings.linkCalculator = false
        }
        fn(d.activePlan)
      }),
    [plan, update],
  )
  const benchmarks = useMemo(() => mergeDatasets(BUILTIN_DATASET, data.customBenchmarks), [data.customBenchmarks])

  const value: Store = { workspace, updateWorkspace, setActive, athletes, isTeam, athleteId, addAthlete, data, update, replace: setData, plan, linked, editFitness, result, prediction, benchmarks, predictionBasePlan }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}
