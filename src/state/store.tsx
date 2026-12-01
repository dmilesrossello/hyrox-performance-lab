/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LocalStorageRepository, type DataRepository } from '../storage/repository'
import type { AppData } from '../storage/schema'
import { createPlan } from '../engine/plan'
import { predict, type PredictionResult } from '../engine/prediction'
import { evaluateRace, type RaceResult } from '../engine/race'
import { BUILTIN_DATASET, mergeDatasets, type BenchmarkDataset } from '../engine/benchmarks'
import type { RacePlan } from '../engine/model'

interface Store {
  data: AppData
  /** Immutable update: receives a draft clone, mutate it freely. */
  update: (fn: (draft: AppData) => void) => void
  replace: (data: AppData) => void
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

export function StoreProvider({ children, repository }: { children: ReactNode; repository?: DataRepository }) {
  const repo = useMemo(() => repository ?? new LocalStorageRepository(), [repository])
  const [data, setData] = useState<AppData>(() => repo.load())
  const saveTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => repo.save(data), 250)
    return () => window.clearTimeout(saveTimer.current)
  }, [data, repo])

  const update = useCallback((fn: (draft: AppData) => void) => {
    setData((prev) => {
      const draft = structuredClone(prev)
      fn(draft)
      return draft
    })
  }, [])

  const result = useMemo(() => evaluateRace(data.activePlan), [data.activePlan])
  const predictionBasePlan = useMemo(() => predictionBase(data), [data])
  const prediction = useMemo(
    () =>
      predict(predictionBasePlan, data.tests, data.races, {
        useCalibration: data.settings.useCalibration,
        monteCarloRuns: 300,
        seed: 42,
        asOf: new Date().toISOString().slice(0, 10),
      }),
    [predictionBasePlan, data.tests, data.races, data.settings.useCalibration],
  )
  const benchmarks = useMemo(() => mergeDatasets(BUILTIN_DATASET, data.customBenchmarks), [data.customBenchmarks])

  const value: Store = { data, update, replace: setData, result, prediction, benchmarks, predictionBasePlan }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}
