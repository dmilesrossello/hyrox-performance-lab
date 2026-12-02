/**
 * SYSTEM MAP: the single source of truth for how HYROX Performance Lab fits together.
 *
 * The in-app "System map" page draws this, and `docs/ARCHITECTURE.md` (Mermaid) is generated from it
 * with `npm run diagram`. Tests in `graph.test.ts` fail when:
 *  - a source file in `src/` belongs to no node (so new modules must be placed on the map),
 *  - a node lists a file that no longer exists,
 *  - an edge points at a node that does not exist,
 *  - docs/ARCHITECTURE.md is out of date with this file.
 *
 * How to edit
 *  - New module: add its path to an existing node's `files`, or add a node (pick a lane and a row).
 *  - New data flow: add an edge. `kind: 'data'` moves records or numbers, `'control'` is a rule,
 *    check or setting, `'planned'` is not built yet. Keep labels short (what flows, not how).
 *  - Something planned: give the node `status: 'planned'` so it draws dashed.
 * Then run `npm run diagram` and commit both files.
 *
 * Kept dependency-free so `node scripts/architecture.ts` can import it directly.
 */

export type LaneId = 'sources' | 'ingest' | 'storage' | 'model' | 'analysis' | 'app' | 'pages' | 'delivery'

/** Foundry-style resource types; each gets its own icon and colour. */
export type NodeKind = 'source' | 'transform' | 'dataset' | 'reference' | 'model' | 'logic' | 'state' | 'page' | 'doc' | 'pipeline'

export interface Lane {
  id: LaneId
  label: string
  sub: string
}

export interface ArchNode {
  id: string
  label: string
  kind: NodeKind
  lane: LaneId
  /** Vertical slot in the lane (0 = top). Fractions are fine for alignment. */
  row: number
  /** One or two plain-language sentences: what it is and what it does. */
  summary: string
  /** Repository paths that implement this node (empty for outside sources). */
  files: string[]
  status?: 'live' | 'planned'
}

export type EdgeKind = 'data' | 'control' | 'planned'

export interface ArchEdge {
  from: string
  to: string
  label: string
  kind?: EdgeKind
  /** Draw arrows on both ends (read and write). */
  both?: boolean
  /** Background wiring (e.g. every page reads the app state): drawn faint until selected. */
  minor?: boolean
}

export const LANES: Lane[] = [
  { id: 'sources', label: 'Sources', sub: 'What goes in' },
  { id: 'ingest', label: 'Ingest', sub: 'Parse and convert' },
  { id: 'storage', label: 'Data', sub: 'Saved and reference data' },
  { id: 'model', label: 'Model core', sub: 'Race model and prediction' },
  { id: 'analysis', label: 'Analysis', sub: 'Questions on top of the model' },
  { id: 'app', label: 'App', sub: 'State and shell' },
  { id: 'pages', label: 'Pages', sub: 'What you see' },
  { id: 'delivery', label: 'Docs & delivery', sub: 'Explain, check, ship' },
]

export const NODES: ArchNode[] = [
  // ---------------- Sources ----------------
  { id: 'profile', label: 'Athlete profile', kind: 'source', lane: 'sources', row: 0, files: [], summary: 'Name, sex, division and goal time for each athlete (Danny, Diego) plus the doubles team.' },
  { id: 'manual-tests', label: 'Manual tests', kind: 'source', lane: 'sources', row: 1, files: [], summary: 'Run time trials, 8 x 1 km intervals, hybrid runs, station tests, stage simulations and custom tests, typed in on the Tests page.' },
  { id: 'race-results', label: 'Race & sim results', kind: 'source', lane: 'sources', row: 2, files: [], summary: 'Finish time and, when available, the 8 run splits, station times and Roxzone of real races and full simulations.' },
  { id: 'watch-files', label: 'Watch files (.fit)', kind: 'source', lane: 'sources', row: 3, files: [], summary: 'Activity files from Garmin, COROS, Polar, Suunto or Wahoo: laps plus 1 Hz heart rate and speed.' },
  { id: 'coros-api', label: 'COROS connector', kind: 'source', lane: 'sources', row: 4, status: 'planned', files: [], summary: 'Planned: pull activities and laps straight from COROS instead of uploading files by hand.' },
  { id: 'erg-csv', label: 'Erg CSV', kind: 'source', lane: 'sources', row: 5, files: [], summary: 'Concept2 Logbook exports (or any CSV with date, time and distance) for SkiErg and RowErg pieces.' },
  { id: 'rulebook', label: 'HYROX rulebook', kind: 'source', lane: 'sources', row: 6, files: [], summary: 'Official race structure: 8 x 1 km runs, 8 stations, loads and distances per division.' },
  { id: 'published', label: 'Published benchmarks', kind: 'source', lane: 'sources', row: 7, files: [], summary: 'Cited public data: HYROX, independent results analyses and peer-reviewed studies. Nothing invented.' },
  { id: 'venue-data', label: 'Venue measurements', kind: 'source', lane: 'sources', row: 8, files: [], summary: 'Roxzone metres per station for each event, measured by the athlete or shared by others.' },

  // ---------------- Ingest ----------------
  { id: 'records', label: 'Record types', kind: 'transform', lane: 'ingest', row: 1, files: ['src/engine/records.ts'], summary: 'The shape of a test, race, profile and prediction snapshot. Everything that enters the app is converted into these.' },
  { id: 'fit-decoder', label: 'FIT decoder', kind: 'transform', lane: 'ingest', row: 3, files: ['src/engine/fit.ts'], summary: 'Reads session, lap and 1 Hz record messages from a .fit file, entirely in the browser.' },
  { id: 'fit-analysis', label: 'Watch file analysis', kind: 'transform', lane: 'ingest', row: 4, files: ['src/engine/fitAnalysis.ts'], summary: 'Labels laps (run or station), measures aerobic decoupling, cardiac drift, run fade, run-after-station slowdown, steady heart rate, efficiency, heart-rate recovery and station heart rate, and turns the file into tests.' },
  { id: 'erg-import', label: 'Erg import', kind: 'transform', lane: 'ingest', row: 5, files: ['src/engine/ergImport.ts'], summary: 'Detects CSV columns and turns SkiErg and Row pieces into station tests, with a preview before saving.' },
  { id: 'pyrox', label: 'Benchmark builder', kind: 'transform', lane: 'ingest', row: 7, files: ['scripts/pyrox_benchmarks.py'], summary: 'Offline Python script that builds an importable benchmark JSON from the open pyrox results dataset.' },

  // ---------------- Data ----------------
  { id: 'workspace', label: 'Workspace', kind: 'dataset', lane: 'storage', row: 1, files: ['src/storage/schema.ts'], summary: 'Everything saved: one data set per athlete (profile, tests, races, scenarios, prediction snapshots, custom benchmarks, venues, settings) plus the team. Versioned with migrations.' },
  { id: 'repository', label: 'Browser storage', kind: 'dataset', lane: 'storage', row: 2.5, files: ['src/storage/repository.ts'], summary: 'Saves the workspace in this browser (localStorage). The app only talks to a DataRepository interface, so a cloud store can replace it.' },
  { id: 'cloud', label: 'Cloud database', kind: 'dataset', lane: 'storage', row: 3.5, status: 'planned', files: [], summary: 'Planned: shared storage with sign-in (for example Supabase) so data syncs across devices and partners.' },
  { id: 'export', label: 'Export & backup', kind: 'dataset', lane: 'storage', row: 4.5, files: ['src/storage/export.ts'], summary: 'JSON backup and restore, and CSV exports of tests, races, predictions and race plans.' },
  { id: 'standards', label: 'Race standards', kind: 'reference', lane: 'storage', row: 6, files: ['src/engine/standards.ts'], summary: 'Divisions, stations, loads and distances from the HYROX rulebook.' },
  { id: 'benchmarks', label: 'Benchmark database', kind: 'reference', lane: 'storage', row: 7, files: ['src/engine/benchmarks.ts'], summary: 'Sourced reference times, each labelled official, third-party, scientific or estimated. Imported data merges in.' },
  { id: 'venues', label: 'Venue profiles', kind: 'reference', lane: 'storage', row: 8, files: ['src/engine/venues.ts'], summary: 'Roxzone metres per station for each event (Spain 26/27 included), each marked measured, shared or estimated.' },

  // ---------------- Model core ----------------
  { id: 'plan', label: 'Race plan', kind: 'model', lane: 'model', row: 5.5, files: ['src/engine/plan.ts'], summary: 'Builds a race plan: base run pace, station times, Roxzone, loads and pacing for one division.' },
  { id: 'fatigue', label: 'Fatigue model', kind: 'model', lane: 'model', row: 4.5, files: ['src/engine/model.ts'], summary: 'Three fatigue stores (legs, grip, systemic). Each segment adds load, part of it is kept between segments, and each segment slows by how sensitive it is to the current state. Defaults are model assumptions.' },
  { id: 'race', label: 'Race simulator', kind: 'model', lane: 'model', row: 3, files: ['src/engine/race.ts', 'src/engine/time.ts'], summary: 'Runs a plan through the race in order: 16 segment times plus Roxzone, with fatigue applied.' },
  { id: 'prediction', label: 'Prediction engine', kind: 'model', lane: 'model', row: 1.5, files: ['src/engine/prediction.ts', 'src/engine/random.ts', 'src/engine/index.ts'], summary: 'Turns tests and races into a calibrated plan: Riegel running fit, endurance factor, heart-rate factors, station scaling, personal fatigue from hybrid runs, race calibration, then a seeded Monte Carlo for the range.' },
  { id: 'heart-rate', label: 'Heart-rate model', kind: 'model', lane: 'model', row: 6.5, files: ['src/engine/heartRate.ts'], summary: 'Turns watch-file heart rate into four bounded factors: durability (decoupling) slows late runs, station and run heart rate weight whole-body load (TRIMP), heart-rate recovery sets fatigue clearance, and speed per heartbeat updates an old running test.' },
  { id: 'team', label: 'Doubles team', kind: 'model', lane: 'model', row: 0, files: ['src/engine/team.ts'], summary: 'Combines two athletes: runs at the slower partner\'s pace, station work split by who is faster, doubles station factor.' },

  // ---------------- Analysis ----------------
  { id: 'accuracy', label: 'Accuracy snapshots', kind: 'logic', lane: 'analysis', row: 0.5, files: ['src/engine/accuracy.ts'], summary: 'Freezes each day\'s prediction, then compares every earlier snapshot with a real race result to measure error by how far ahead it was made.' },
  { id: 'analytics', label: 'Analytics', kind: 'logic', lane: 'analysis', row: 2, files: ['src/engine/analytics.ts'], summary: 'Fatigue cost, weaknesses against benchmarks, and the time saved per minute of improvement in each area.' },
  { id: 'levers', label: 'Improvement levers', kind: 'logic', lane: 'analysis', row: 3, files: ['src/engine/levers.ts'], summary: 'Plan changes such as 5% faster running or a smaller station time, shared by Target and Analytics.' },
  { id: 'target', label: 'Target solver', kind: 'logic', lane: 'analysis', row: 4, files: ['src/engine/target.ts'], summary: 'Finds the pace, station and Roxzone times needed for a goal finish, solved through the full fatigue model.' },
  { id: 'scenarios', label: 'Scenarios', kind: 'logic', lane: 'analysis', row: 5, files: ['src/engine/scenarios.ts'], summary: 'Saved race plans compared side by side, segment by segment.' },
  { id: 'progress', label: 'Progress replay', kind: 'logic', lane: 'analysis', row: 6, files: ['src/engine/progress.ts'], summary: 'Replays the prediction on each day a test or race was logged, using only the data known that day, plus the trend of each repeated test.' },

  // ---------------- App ----------------
  { id: 'store', label: 'App state', kind: 'state', lane: 'app', row: 2.5, files: ['src/state/store.tsx'], summary: 'Holds the workspace in memory, recomputes the prediction, race plan, team and snapshots when data changes, and autosaves.' },
  { id: 'shell', label: 'App shell & UI kit', kind: 'state', lane: 'app', row: 4.5, files: ['src/App.tsx', 'src/main.tsx', 'src/index.css', 'src/components/ui.tsx', 'src/components/chartTheme.ts'], summary: 'Navigation, profile switcher, dark theme and shared inputs and charts used by every page.' },

  // ---------------- Pages ----------------
  { id: 'p-overview', label: 'Overview', kind: 'page', lane: 'pages', row: 0, files: ['src/views/Overview.tsx', 'src/components/FirstRunGuide.tsx', 'src/components/firstRun.ts', 'src/components/ProgressPanel.tsx'], summary: 'Predicted finish and range, progress over time, where the time goes, biggest gains and the next test to do. A new profile gets a three-step getting-started guide and a clear notice while the prediction still uses example data.' },
  { id: 'p-plan', label: 'Race plan', kind: 'page', lane: 'pages', row: 1, files: ['src/views/Calculator.tsx', 'src/components/RoxzonePanel.tsx'], summary: 'Every segment editable, linked to tests by default, with venue Roxzone and fatigue controls.' },
  { id: 'p-prediction', label: 'Prediction', kind: 'page', lane: 'pages', row: 2, files: ['src/views/Prediction.tsx'], summary: 'Optimistic, realistic and conservative times and how they were built.' },
  { id: 'p-tests', label: 'Tests & uploads', kind: 'page', lane: 'pages', row: 3, files: ['src/views/Testing.tsx', 'src/components/FitImportPanel.tsx'], summary: 'Log tests and races, upload watch files and erg CSVs.' },
  { id: 'p-target', label: 'Target', kind: 'page', lane: 'pages', row: 4, files: ['src/views/Target.tsx'], summary: 'What it takes to hit a finish time.' },
  { id: 'p-scenarios', label: 'Scenarios', kind: 'page', lane: 'pages', row: 5, files: ['src/views/Scenarios.tsx'], summary: 'Saved plans and comparisons.' },
  { id: 'p-analytics', label: 'Analytics', kind: 'page', lane: 'pages', row: 6, files: ['src/views/Analytics.tsx'], summary: 'Fatigue, weaknesses and where time is won.' },
  { id: 'p-accuracy', label: 'Accuracy', kind: 'page', lane: 'pages', row: 7, files: ['src/views/Accuracy.tsx'], summary: 'Saved predictions against real results.' },
  { id: 'p-benchmarks', label: 'Benchmarks', kind: 'page', lane: 'pages', row: 8, files: ['src/views/Benchmarks.tsx'], summary: 'Reference times with their sources.' },
  { id: 'p-settings', label: 'Settings & data', kind: 'page', lane: 'pages', row: 9, files: ['src/views/DataSettings.tsx'], summary: 'Profile, export and import, and every model assumption.' },
  { id: 'p-team', label: 'Team view', kind: 'page', lane: 'pages', row: 10, files: ['src/views/Team.tsx'], summary: 'D-Molition doubles prediction, team progress over time, work split and team accuracy.' },

  // ---------------- Docs & delivery ----------------
  { id: 'whitepaper', label: 'White paper', kind: 'doc', lane: 'delivery', row: 0.5, files: ['src/whitepaper/WhitePaper.tsx'], summary: 'Plain-language explanation of every calculation, shown with the athlete\'s own live numbers.' },
  { id: 'register', label: 'Assumptions register', kind: 'doc', lane: 'delivery', row: 1.5, files: ['src/whitepaper/register.ts'], summary: 'Every model setting with its source label, plus the dated change log that sets the model version.' },
  { id: 'methodology', label: 'Methodology docs', kind: 'doc', lane: 'delivery', row: 2.5, files: ['docs/METHODOLOGY.md', 'README.md', 'CLAUDE.md'], summary: 'Developer write-up of the model and the working rules for anyone (or any agent) changing the code.' },
  { id: 'system-map', label: 'System map', kind: 'doc', lane: 'delivery', row: 3.5, files: ['src/architecture/graph.ts', 'src/architecture/mermaid.ts', 'src/views/Architecture.tsx', 'docs/ARCHITECTURE.md', 'scripts/architecture.ts'], summary: 'This diagram. Defined in code, drawn in the app and exported to Mermaid; tests keep it in step with the repository.' },
  { id: 'ci', label: 'CI checks', kind: 'pipeline', lane: 'delivery', row: 5, files: ['.github/workflows/deploy.yml', 'scripts/check-whitepaper.sh'], summary: 'On every push and pull request: white paper check, unit tests and a production build.' },
  { id: 'pages-deploy', label: 'GitHub Pages', kind: 'pipeline', lane: 'delivery', row: 6, files: [], summary: 'The live app, deployed from main after CI passes.' },
]

export const EDGES: ArchEdge[] = [
  // sources -> ingest / data
  { from: 'profile', to: 'workspace', label: 'profile, division, goal' },
  { from: 'manual-tests', to: 'records', label: 'typed tests' },
  { from: 'race-results', to: 'records', label: 'finish + splits' },
  { from: 'watch-files', to: 'fit-decoder', label: '.fit bytes' },
  { from: 'coros-api', to: 'fit-decoder', label: 'activity files', kind: 'planned' },
  { from: 'erg-csv', to: 'erg-import', label: 'CSV rows' },
  { from: 'rulebook', to: 'standards', label: 'loads, distances' },
  { from: 'published', to: 'benchmarks', label: 'cited values' },
  { from: 'published', to: 'pyrox', label: 'open results data' },
  { from: 'venue-data', to: 'venues', label: 'Roxzone metres' },

  // ingest -> data
  { from: 'fit-decoder', to: 'fit-analysis', label: 'laps, HR, speed' },
  { from: 'fit-analysis', to: 'records', label: 'tests + HR metrics' },
  { from: 'records', to: 'heart-rate', label: 'HR metrics' },
  { from: 'heart-rate', to: 'prediction', label: 'HR factors' },
  { from: 'erg-import', to: 'records', label: 'station tests' },
  { from: 'records', to: 'workspace', label: 'tests, races' },
  { from: 'pyrox', to: 'benchmarks', label: 'benchmark JSON' },

  // data
  { from: 'workspace', to: 'repository', label: 'save / load', both: true },
  { from: 'repository', to: 'cloud', label: 'swap DataRepository', kind: 'planned' },
  { from: 'workspace', to: 'export', label: 'backup / restore', both: true },
  { from: 'repository', to: 'store', label: 'load · autosave', both: true },
  { from: 'workspace', to: 'store', label: 'active athlete' },
  { from: 'benchmarks', to: 'store', label: 'built-in + imported' },
  { from: 'standards', to: 'plan', label: 'division standards' },
  { from: 'venues', to: 'plan', label: 'venue Roxzone' },
  { from: 'benchmarks', to: 'analytics', label: 'field comparison' },

  // model core
  { from: 'plan', to: 'prediction', label: 'base plan' },
  { from: 'fatigue', to: 'race', label: 'fatigue settings' },
  { from: 'prediction', to: 'race', label: 'calibrated plan', both: true },
  { from: 'prediction', to: 'team', label: 'each partner' },
  { from: 'prediction', to: 'store', label: 'tests in · range out', both: true },
  { from: 'team', to: 'store', label: 'doubles prediction' },
  { from: 'race', to: 'store', label: 'live race plan' },

  // analysis
  { from: 'prediction', to: 'accuracy', label: 'daily snapshot' },
  { from: 'team', to: 'accuracy', label: 'team snapshot' },
  { from: 'workspace', to: 'accuracy', label: 'snapshots, race results', both: true },
  { from: 'race', to: 'analytics', label: 'fatigue cost' },
  { from: 'levers', to: 'analytics', label: 'gain per minute' },
  { from: 'levers', to: 'target', label: 'strategies' },
  { from: 'race', to: 'target', label: 'solve through model' },
  { from: 'race', to: 'scenarios', label: 'evaluate plans' },
  { from: 'prediction', to: 'progress', label: 'replay per day' },
  { from: 'team', to: 'progress', label: 'team replay' },

  // app -> pages
  { from: 'store', to: 'p-overview', label: 'live data', minor: true },
  { from: 'store', to: 'p-plan', label: 'live data', minor: true },
  { from: 'store', to: 'p-prediction', label: 'live data', minor: true },
  { from: 'store', to: 'p-tests', label: 'live data', minor: true },
  { from: 'store', to: 'p-target', label: 'live data', minor: true },
  { from: 'store', to: 'p-scenarios', label: 'live data', minor: true },
  { from: 'store', to: 'p-analytics', label: 'live data', minor: true },
  { from: 'store', to: 'p-accuracy', label: 'live data', minor: true },
  { from: 'store', to: 'p-benchmarks', label: 'live data', minor: true },
  { from: 'store', to: 'p-settings', label: 'live data', minor: true },
  { from: 'store', to: 'p-team', label: 'live data', minor: true },
  { from: 'shell', to: 'store', label: 'provides', kind: 'control', minor: true },
  { from: 'analytics', to: 'p-overview', label: 'top gains' },
  { from: 'analytics', to: 'p-analytics', label: 'charts' },
  { from: 'target', to: 'p-target', label: 'required splits' },
  { from: 'scenarios', to: 'p-scenarios', label: 'comparison' },
  { from: 'accuracy', to: 'p-accuracy', label: 'error by lead time' },
  { from: 'accuracy', to: 'p-team', label: 'team accuracy' },
  { from: 'progress', to: 'p-overview', label: 'finish over time' },
  { from: 'progress', to: 'p-team', label: 'team progress' },
  { from: 'fit-analysis', to: 'p-tests', label: 'lap preview' },

  // docs & delivery
  { from: 'store', to: 'whitepaper', label: 'live numbers' },
  { from: 'register', to: 'whitepaper', label: 'assumptions + log' },
  { from: 'fatigue', to: 'register', label: 'every setting documented', kind: 'control' },
  { from: 'store', to: 'register', label: 'reads model version', kind: 'control', minor: true },
  { from: 'methodology', to: 'whitepaper', label: 'kept in step', kind: 'control', both: true },
  { from: 'system-map', to: 'ci', label: 'coverage test', kind: 'control' },
  { from: 'whitepaper', to: 'ci', label: 'engine change needs paper', kind: 'control' },
  { from: 'shell', to: 'ci', label: 'tests + build' },
  { from: 'ci', to: 'pages-deploy', label: 'deploy main' },
]

/** Plain-language names for node kinds (legend and details panel). */
export const KIND_LABEL: Record<NodeKind, string> = {
  source: 'Source',
  transform: 'Transform',
  dataset: 'Dataset',
  reference: 'Reference data',
  model: 'Model',
  logic: 'Logic',
  state: 'App',
  page: 'Page',
  doc: 'Docs',
  pipeline: 'Pipeline',
}

export const REPO_URL = 'https://github.com/dmilesrossello/hyrox-performance-lab'
