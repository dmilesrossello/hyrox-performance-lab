/**
 * Assumptions register for the white paper. Typed as Record<keyof FatigueModelParams, ...> so the
 * build FAILS if a model setting is added without being documented here.
 *
 * RULE: any change to src/engine (formulas, defaults, new inputs) must update the white paper
 * (src/whitepaper/) in the same commit and add a CHANGELOG file in ./changelog/. CI enforces this.
 */
import type { FatigueModelParams } from '../engine/model'

export type Kind = 'standard' | 'source' | 'assumption'

export interface ParamDoc {
  label: string
  kind: Kind
  /** Plain-language meaning. */
  text: string
}

export const PARAM_DOCS: Record<keyof FatigueModelParams, ParamDoc> = {
  load: { label: 'Fatigue load per minute', kind: 'assumption', text: 'How much legs, grip and whole-body (systemic) fatigue each minute of each segment adds. Hand-tuned so the race shows the pattern reported in studies (runs after sled push, burpee broad jumps and lunges are slowest).' },
  susceptibility: { label: 'Fatigue sensitivity per segment', kind: 'assumption', text: 'How much each segment slows (in %) per unit of fatigue in each dimension. Runs and lunges react mainly to leg fatigue, the farmers carry to grip fatigue.' },
  retention: { label: 'Fatigue carried over', kind: 'assumption', text: 'Share of each fatigue type still there at the next segment. Legs clear fastest, whole-body fatigue barely clears during a race.' },
  maxSlowdownPct: { label: 'Maximum slowdown', kind: 'assumption', text: 'No single segment can be slowed by more than this % by fatigue. A safety cap.' },
  intensityExponent: { label: 'Intensity cost', kind: 'assumption', text: 'Running faster than your base pace adds fatigue load by (base / actual pace) to this power.' },
  runReferenceDistanceKm: { label: 'Running reference distance', kind: 'assumption', text: 'Running tests are converted to the pace you could hold for this distance, because 8 x 1 km inside a 60-120 minute race behaves like a long run, not a 1 km sprint.' },
  defaultRiegelExponent: { label: 'Riegel exponent (default)', kind: 'source', text: 'How much slower you get as distance grows. 1.06 is Riegel (1981). Replaced by your own value once you log two time trials at different distances.' },
  intervalToRacePct: { label: 'Intervals to race pace', kind: 'assumption', text: '8 x 1 km with rest is faster than continuous race running; the interval average is slowed by this %.' },
  fatiguedTestPenaltyPct: { label: 'Fatigued test adjustment', kind: 'assumption', text: 'A station test done tired is assumed this % slower than fresh, and is corrected back.' },
  loadExponent: { label: 'Weight scaling', kind: 'assumption', text: 'When you tested with a different weight from race weight, time scales by (race weight / test weight) to this power. 1 = proportional (sleds), 0 = weight does not matter (ergs).' },
  quantityExponent: { label: 'Distance / reps scaling', kind: 'assumption', text: 'When you tested a different distance or rep count, time scales by (race amount / test amount) to this power. Slightly above 1 because longer efforts are done slower.' },
  doublesStationFactor: { label: 'Doubles station time', kind: 'assumption', text: 'In doubles, a station takes this fraction of one athlete\'s solo time: half the work each, plus changeovers, minus the benefit of shorter, harder bouts.' },
  roxzonePacePenaltyPct: { label: 'Roxzone speed', kind: 'assumption', text: 'When Roxzone is set in metres, you move through it this % slower than your running base pace (turns, crowds, entering and leaving).' },
}

/** Other fixed numbers inside the engine that are not user-editable settings. */
export const OTHER_ASSUMPTIONS: { label: string; value: string; kind: Kind; text: string }[] = [
  { label: 'Typical interval fade', value: '3%', kind: 'assumption', text: 'Fade from the first to last pair of 8 x 1 km reps considered normal. Each extra 1% adds 10% to how fast whole-body fatigue builds (limits 0.7-1.5).' },
  { label: 'Typical aerobic decoupling', value: '5%', kind: 'assumption', text: 'Common coaching rule of thumb for a durable athlete. Each extra 1% adds 1/15 (about 7%) to how fast whole-body fatigue builds (limits 0.8-1.5) and 2.5% to late-run fatigue (limits 0.85-1.4, rising from run 1 to run 8).' },
  { label: 'Fair decoupling test', value: '60-88% of max HR, 30+ min, steady speed', kind: 'assumption', text: 'Decoupling from a steady effort counts fully. Shorter runs count less (down to 40%); a run whose halves differ by more than 5% in speed (a progression or fade) is left out when a steady run exists, otherwise it counts 30%; one outside the heart-rate band counts half. Per-file values are kept within -5% to 25%; the latest three files are pooled.' },
  { label: 'Durability vs. measured fatigue', value: '2 / (k + 2)', kind: 'assumption', text: 'With k measured runs after stations (hybrid runs, benchmark workout runs), the heart-rate durability factor is raised to this power: real run data outweighs the heart-rate proxy.' },
  { label: 'Maximum heart rate', value: 'highest in your files', kind: 'source', text: 'Highest heart rate in your watch files and tests of the last 365 days, as in Smyth et al. (2022). Underestimated if you never reach your true maximum.' },
  { label: 'Resting heart rate', value: '60 bpm', kind: 'assumption', text: 'Watch files do not include it; used only for heart-rate reserve.' },
  { label: 'HYROX heart-rate reference', value: '89% of reserve', kind: 'source', text: 'Brandt et al. (2025): median average 171 bpm, maximum 185 bpm in a simulated HYROX. With a 60 bpm rest that is 89% of heart-rate reserve. Segments done above this cost more than the model default.' },
  { label: 'Heart-rate cost curve', value: 'e^(1.92 x), limits 0.85-1.25', kind: 'source', text: 'Banister training impulse (TRIMP) weighting of heart-rate reserve, relative to the HYROX reference, scales a segment\'s whole-body load. The limits and the pull toward 1 with few sessions (n / (n + 1)) are model assumptions.' },
  { label: 'Typical heart-rate recovery', value: '30 bpm in 60 s', kind: 'assumption', text: 'Drop after an effort of at least 85% of max followed by 60 s+ of rest or jogging. Each extra bpm adds 2% to fatigue clearance (limits 0.8-1.2).' },
  { label: 'Fitness trend pass-through', value: '50%, max 3%', kind: 'assumption', text: 'When your running test is 14+ days older than your recent steady runs, half the change in speed per heartbeat moves fresh pace, never more than 3%. Heat, hills and wind also move it.' },
  { label: 'Heart-rate data window', value: '120 days, half-life 60 days', kind: 'assumption', text: 'Older watch files are ignored; newer ones count more.' },
  { label: 'Riegel exponent limits', value: '1.01-1.15', kind: 'assumption', text: 'Your fitted value is kept inside this range to avoid wild results from noisy tests.' },
  { label: 'Hybrid-run shrinkage', value: 'n / (n + 2)', kind: 'assumption', text: 'With n hybrid runs, your personal fatigue factor is pulled toward the default until you have more data.' },
  { label: 'Benchmark workout trust', value: '0.7 power', kind: 'assumption', text: 'One benchmark workout moves each run\'s fatigue factor 70% of the way (in log terms) toward what you showed.' },
  { label: 'Race recency half-life', value: '180 days', kind: 'assumption', text: 'A race 6 months old counts half as much as one today. Simulations count 70% of a race; other divisions 50%.' },
  { label: 'Race calibration shrinkage', value: 'n / (n + 1)', kind: 'assumption', text: 'With n races, corrections are pulled toward "no change": one race moves the model half way.' },
  { label: 'Uncertainty spreads', value: 'see section 10', kind: 'assumption', text: 'Spread of each input in the 300 simulated races, based on how well each input is measured.' },
  { label: 'Doubles uneven-split cost', value: '0.5', kind: 'assumption', text: 'Extra station time per unit of work imbalance between partners (the busier one rests less).' },
  { label: 'Generic Roxzone distance', value: '95 m per station', kind: 'assumption', text: 'Used for venues without measured metres, from a whole-race estimate of about 760 m.' },
  { label: 'Snapshot rule', value: '1 a day, 1 a week minimum', kind: 'assumption', text: 'Automatic predictions are saved at most once a day when anything changes, and at least weekly when the app is opened.' },
  { label: 'Accuracy window', value: '6 months', kind: 'assumption', text: 'Predictions made up to 183 days before a race are compared with its result.' },
  { label: 'Easy lap in a watch file', value: '20% slower', kind: 'assumption', text: 'A run lap this much slower than your fast laps (median of the faster half) is easy running, not an interval rep. A continuous run with auto-laps is never an interval test.' },
  { label: 'Short lap = rest', value: 'under 45 s, no distance', kind: 'assumption', text: 'In watch files, a quick lap press without distance (e.g. in the Roxzone) is treated as rest, not a station.' },
  { label: 'Stale test age', value: '120 days', kind: 'assumption', text: 'Tests older than this lower the data-confidence score.' },
  { label: 'Progress replay', value: 'last 40 days, 120 simulations', kind: 'assumption', text: 'The progress line re-runs the prediction on each day you logged data, using only what existed then and today\'s model settings. Fewer simulated races per day keep it fast, so its range is a guide.' },
]

export interface ChangelogEntry {
  date: string
  version: string
  changes: string[]
}

/**
 * One JSON file per change in ./changelog/ (named YYYY-MM-DD-vX.Y-short-slug.json), so parallel
 * branches each add their own file and never conflict on a shared list. Sorted newest first here.
 * Add a file whenever the engine changes; the version must be new (a test checks uniqueness).
 */
const files = import.meta.glob<ChangelogEntry>('./changelog/*.json', { eager: true, import: 'default' })

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Newest first: by date, then by version. */
export const CHANGELOG: ChangelogEntry[] = Object.values(files).sort(
  (a, b) => b.date.localeCompare(a.date) || compareVersions(b.version, a.version),
)
