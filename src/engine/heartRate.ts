/**
 * HEART-RATE MODEL
 * Turns the heart-rate data in uploaded watch files (FIT) into four personal factors that change
 * the prediction. Each one is bounded, shrunk toward "no change" while data is thin, and switched
 * off when its data is missing.
 *
 *  1. Durability (aerobic decoupling or cardiac drift) -> late-race run fatigue and how fast
 *     whole-body fatigue builds. Smyth et al. (2022, Sports Med, 82,303 marathon runners) showed that
 *     decoupling of heart rate from speed marks the point where pace starts to fall, and that adding it
 *     to a fitness-only model cut marathon prediction error by about a tenth.
 *  2. Heart-rate cost per segment (average HR on each station and run in hybrid sessions, as % of
 *     heart-rate reserve) -> how much whole-body load that segment adds. Weighted with Banister's
 *     TRIMP curve (e^(1.92 x)), relative to the HYROX average in Brandt et al. (2025).
 *  3. Heart-rate recovery (HR drop in the first 60 s of rest after hard efforts) -> how much fatigue
 *     clears between segments. Faster HR recovery is a marker of better fitness and recovery
 *     (Buchheit 2014, Daanen et al. 2012).
 *  4. Aerobic fitness trend (speed per heartbeat on steady runs, now vs. when your running test was
 *     done) -> a small, damped correction of fresh running pace when the test is out of date.
 *
 * HRmax is your highest recorded heart rate across watch files (the method Smyth et al. used).
 * Resting HR is not in the data, so a typical 60 bpm is assumed.
 *
 * All slopes and limits below are MODEL ASSUMPTIONS, documented in the white paper.
 */
import type { SegmentType } from './model'
import type { TestRecord } from './records'
import { STATION_IDS } from './standards'
import { clamp } from './time'

export const HR_MODEL = {
  /** Assumed resting heart rate (bpm) for heart-rate reserve. */
  restingHr: 60,
  /** Files older than this (days) are ignored. */
  windowDays: 120,
  /** Recency half-life (days) when several files exist. */
  halfLifeDays: 60,
  // 1. Durability
  /** Decoupling regarded as typical (%), the common 5% coaching mark. */
  typicalDecouplingPct: 5,
  /** Each 1% of decoupling above typical adds this fraction to late-run fatigue (1/40 = 2.5%). */
  durabilityRunSlope: 1 / 40,
  durabilityRunLimits: [0.85, 1.4] as const,
  /** Each 1% of decoupling above typical adds this fraction to whole-body load. */
  durabilityEnduranceSlope: 1 / 15,
  durabilityEnduranceLimits: [0.8, 1.5] as const,
  /** Steady HR band (% of HRmax) in which decoupling is a fair aerobic durability test. */
  steadyBandPctMax: [60, 88] as const,
  /** Minimum steady minutes for a full-weight decoupling. */
  steadyMinMinutes: 30,
  /** Halves differing in speed by more than this % are not a steady effort (a progression or a fade). */
  steadySpeedTolerancePct: 5,
  /** Weight of a decoupling from an unsteady effort. */
  unsteadyWeight: 0.3,
  /** Per-file decoupling is kept within these limits (%) before pooling. */
  decouplingLimits: [-5, 25] as const,
  // 2. Heart-rate cost
  /** Banister TRIMP weighting exponent (men 1.92; women 1.67). */
  trimpExponent: 1.92,
  /** Heart-rate reserve fraction of an average HYROX: Brandt et al. 2025 median 171 of 185 bpm with 60 bpm rest. */
  referenceReserve: (170.9 - 60) / (185 - 60),
  costLimits: [0.85, 1.25] as const,
  // 3. Recovery
  /** HR drop in 60 s regarded as typical after a hard effort (bpm). */
  typicalRecoveryBpm: 30,
  /** Each bpm above typical adds this to recovery capacity. */
  recoverySlope: 1 / 50,
  recoveryLimits: [0.8, 1.2] as const,
  // 4. Fitness trend
  /** Only steady files whose average HR is within this % of HRmax count for efficiency. */
  efficiencyBandPctMax: [60, 88] as const,
  /** Share of an efficiency change passed on to fresh running pace. */
  trendPassThrough: 0.5,
  /** Largest pace correction (fraction). */
  trendLimit: 0.03,
  /** Days before / after the running test that count as its baseline, and the "recent" window. */
  trendBaselineDays: 21,
  trendRecentDays: 28,
  /** Running test must be this many days older than the recent files. */
  trendMinGapDays: 14,
}

export interface HrFactor {
  /** 1 = no change. */
  factor: number
  /** Number of watch files behind it. */
  n: number
  /** Plain-language summary of the data. */
  detail: string
}

export interface HeartRateAnalysis {
  hrMaxBpm: number | null
  restingHr: number
  durability: (HrFactor & { decouplingPct: number; enduranceFactor: number }) | null
  /** Systemic-load factor per segment from its heart rate. */
  cost: Partial<Record<SegmentType, HrFactor & { hr: number; reservePct: number }>>
  recovery: (HrFactor & { bpm: number }) | null
  trend: (HrFactor & { changePct: number }) | null
  /** Seconds each signal moves the realistic finish (positive = slower). Filled in by predict(). */
  effectSec: { durability: number; cost: number; recovery: number; trend: number; total: number }
  /** Endurance factor the prediction would use without heart rate (for the effect calculation). */
  enduranceWithoutHr: number
  notes: string[]
}

const dayMs = 86_400_000
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / dayMs
const shrinkN = (f: number, n: number) => Math.pow(f, n / (n + 1))

/** Highest heart rate in the watch files and manual entries of the last year. */
export function estimateHrMax(tests: TestRecord[], asOf: string): number | null {
  const xs: number[] = []
  for (const t of tests) {
    if (days(t.date, asOf) > 365) continue
    for (const x of [t.maxHr, t.fit?.hrMaxBpm, ...Object.values(t.fit?.stationHr ?? {}), ...(t.fit?.runHr ?? [])]) {
      if (x != null && x > 100 && x < 230) xs.push(x)
    }
  }
  return xs.length ? Math.max(...xs) : null
}

/** Banister-weighted cost of working at `hr`, relative to an average HYROX. */
export function hrCostFactor(hr: number, hrMax: number, resting = HR_MODEL.restingHr): { factor: number; reserve: number } {
  const reserve = clamp((hr - resting) / Math.max(1, hrMax - resting), 0, 1.05)
  const f = Math.exp(HR_MODEL.trimpExponent * (reserve - HR_MODEL.referenceReserve))
  return { factor: clamp(f, HR_MODEL.costLimits[0], HR_MODEL.costLimits[1]), reserve }
}

export function emptyHeartRate(): HeartRateAnalysis {
  return {
    hrMaxBpm: null,
    restingHr: HR_MODEL.restingHr,
    durability: null,
    cost: {},
    recovery: null,
    trend: null,
    effectSec: { durability: 0, cost: 0, recovery: 0, trend: 0, total: 0 },
    enduranceWithoutHr: 1,
    notes: [],
  }
}

/**
 * Read every heart-rate signal from the tests. `runTestDate` is the date of the newest running test
 * behind fresh pace (for the fitness trend); null switches the trend off.
 */
export function analyseHeartRate(tests: TestRecord[], asOf: string, runTestDate: string | null): HeartRateAnalysis {
  const out = emptyHeartRate()
  const M = HR_MODEL
  const hrMax = estimateHrMax(tests, asOf)
  out.hrMaxBpm = hrMax
  const recent = tests.filter((t) => t.fit && days(t.date, asOf) >= 0 && days(t.date, asOf) <= M.windowDays)
  const recency = (t: TestRecord) => Math.pow(0.5, days(t.date, asOf) / M.halfLifeDays)
  if (!recent.length) {
    out.notes.push('No watch files from the last 120 days: heart rate does not change the prediction.')
    return out
  }

  // ---- 1. Durability ----
  const unsteady = (t: TestRecord) => Math.abs(t.fit!.steadySpeedChangePct ?? 0) > M.steadySpeedTolerancePct
  const withD = recent.filter((t) => (t.fit!.decouplingPct ?? t.fit!.cardiacDriftPct) != null)
  // An unsteady effort (progression, fade) only counts when there is no steady one.
  const steadyOnes = withD.filter((t) => !unsteady(t))
  const dFiles = (steadyOnes.length ? steadyOnes : withD).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3)
  if (dFiles.length) {
    let w = 0
    let acc = 0
    for (const t of dFiles) {
      const f = t.fit!
      const d = clamp((f.decouplingPct ?? f.cardiacDriftPct)!, ...M.decouplingLimits)
      // A fair test: steady effort (aerobic band) for long enough. Otherwise it counts half.
      let q = f.decouplingPct != null ? 1 : 0.6
      if (f.steadyHr != null && hrMax) {
        const pct = (f.steadyHr / hrMax) * 100
        if (pct < M.steadyBandPctMax[0] || pct > M.steadyBandPctMax[1]) q *= 0.5
      }
      if (f.steadyMin != null) q *= clamp(f.steadyMin / M.steadyMinMinutes, 0.4, 1)
      if (unsteady(t)) q *= M.unsteadyWeight
      const wt = q * recency(t)
      acc += d * wt
      w += wt
    }
    const d = acc / w
    const n = dFiles.length
    const runF = clamp(1 + (d - M.typicalDecouplingPct) * M.durabilityRunSlope, ...M.durabilityRunLimits)
    const endF = clamp(1 + (d - M.typicalDecouplingPct) * M.durabilityEnduranceSlope, ...M.durabilityEnduranceLimits)
    out.durability = {
      decouplingPct: d,
      factor: shrinkN(runF, n),
      enduranceFactor: endF,
      n,
      detail: `${d.toFixed(1)}% decoupling from ${n} file${n > 1 ? 's' : ''} (typical ${M.typicalDecouplingPct}%)`,
    }
  }

  // ---- 2. Heart-rate cost per segment ----
  if (hrMax) {
    const bySeg = new Map<SegmentType, { hr: number; w: number; n: number }>()
    const add = (seg: SegmentType, hr: number | null | undefined, w: number) => {
      if (hr == null || hr < 80) return
      const cur = bySeg.get(seg) ?? { hr: 0, w: 0, n: 0 }
      bySeg.set(seg, { hr: cur.hr + hr * w, w: cur.w + w, n: cur.n + 1 })
    }
    // only race-like sessions: benchmark workouts and hybrid sessions (stations between runs)
    for (const t of recent.filter((x) => x.category === 'stage_sim' || x.category === 'hybrid_run' || x.fit!.stationHr)) {
      const f = t.fit!
      const w = recency(t)
      for (const id of STATION_IDS) add(id, f.stationHr?.[id], w)
      const runs = (f.runHr ?? []).filter((x): x is number => x != null)
      // run 1 of a session starts fresh and is not race-like; use the runs after it when there are some
      const raceRuns = runs.length > 1 ? runs.slice(1) : runs
      if (raceRuns.length) add('run', raceRuns.reduce((a, b) => a + b, 0) / raceRuns.length, w)
    }
    for (const [seg, v] of bySeg) {
      const hr = v.hr / v.w
      const { factor, reserve } = hrCostFactor(hr, hrMax)
      out.cost[seg] = { hr, reservePct: reserve * 100, factor: shrinkN(factor, v.n), n: v.n, detail: `${Math.round(hr)} bpm = ${Math.round(reserve * 100)}% of heart-rate reserve` }
    }
  }

  // ---- 3. Heart-rate recovery ----
  const rFiles = recent.filter((t) => t.fit!.hrRecoveryBpm != null && (t.fit!.hrRecoveryCount ?? 0) > 0)
  if (rFiles.length) {
    let w = 0
    let acc = 0
    let efforts = 0
    for (const t of rFiles) {
      const c = t.fit!.hrRecoveryCount!
      const wt = c * recency(t)
      acc += t.fit!.hrRecoveryBpm! * wt
      w += wt
      efforts += c
    }
    const bpm = acc / w
    const f = clamp(1 + (bpm - M.typicalRecoveryBpm) * M.recoverySlope, ...M.recoveryLimits)
    out.recovery = { bpm, factor: shrinkN(f, efforts), n: rFiles.length, detail: `${Math.round(bpm)} bpm drop in 60 s over ${efforts} effort${efforts > 1 ? 's' : ''} (typical ${M.typicalRecoveryBpm})` }
  }

  // ---- 4. Aerobic fitness trend ----
  if (runTestDate && hrMax) {
    const eligible = tests.filter((t) => {
      const f = t.fit
      if (!f?.efficiency || f.steadyHr == null) return false
      const pct = (f.steadyHr / hrMax) * 100
      return pct >= M.efficiencyBandPctMax[0] && pct <= M.efficiencyBandPctMax[1]
    })
    const base = eligible.filter((t) => Math.abs(days(runTestDate, t.date)) <= M.trendBaselineDays)
    const now = eligible.filter((t) => days(t.date, asOf) >= 0 && days(t.date, asOf) <= M.trendRecentDays && days(runTestDate, t.date) >= M.trendMinGapDays)
    if (base.length && now.length) {
      const mean = (xs: TestRecord[]) => xs.reduce((a, t) => a + t.fit!.efficiency!, 0) / xs.length
      const change = mean(now) / mean(base) - 1
      // better efficiency (more speed per beat) -> faster fresh pace -> factor below 1
      const f = 1 - clamp(change * M.trendPassThrough, -M.trendLimit, M.trendLimit)
      out.trend = { changePct: change * 100, factor: f, n: base.length + now.length, detail: `speed per heartbeat ${change >= 0 ? '+' : ''}${(change * 100).toFixed(1)}% since your running test` }
    }
  }

  if (!hrMax) out.notes.push('No heart-rate maximum in your files yet, so station and run heart rate are not used.')
  return out
}
