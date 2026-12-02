# System map

<!-- Generated from src/architecture/graph.ts by `npm run diagram`. Do not edit by hand. -->

How HYROX Performance Lab fits together, from what goes in (left) to what you see and how it ships (right).
The same map is interactive in the app under **Insights → System map**: click any box to see its files and connections.

**To change it:** edit `src/architecture/graph.ts` (nodes, edges, lanes), run `npm run diagram`, and commit both files.
Tests fail if a source file is on no node, a listed file no longer exists, or this page is out of date.

Solid arrows carry data. Dotted arrows are rules, checks or settings, or things that are planned but not built.

```mermaid
flowchart LR
  subgraph sources["Sources"]
    direction TB
    profile>"Athlete profile"]
    manual_tests>"Manual tests"]
    race_results>"Race & sim results"]
    watch_files>"Watch files (.fit)"]
    coros_api>"COROS connector (planned)"]
    erg_csv>"Erg CSV"]
    rulebook>"HYROX rulebook"]
    published>"Published benchmarks"]
    venue_data>"Venue measurements"]
  end
  subgraph ingest["Ingest"]
    direction TB
    records["Record types"]
    fit_decoder["FIT decoder"]
    fit_analysis["Watch file analysis"]
    erg_import["Erg import"]
    pyrox["Benchmark builder"]
  end
  subgraph storage["Data"]
    direction TB
    workspace[("Workspace")]
    repository[("Browser storage")]
    cloud[("Cloud database (planned)")]
    export[("Export & backup")]
    standards[("Race standards")]
    benchmarks[("Benchmark database")]
    venues[("Venue profiles")]
  end
  subgraph model["Model core"]
    direction TB
    team["Doubles team"]
    prediction["Prediction engine"]
    race["Race simulator"]
    fatigue["Fatigue model"]
    plan["Race plan"]
    heart_rate["Heart-rate model"]
  end
  subgraph analysis["Analysis"]
    direction TB
    accuracy["Accuracy snapshots"]
    analytics["Analytics"]
    levers["Improvement levers"]
    target["Target solver"]
    scenarios["Scenarios"]
    progress["Progress replay"]
  end
  subgraph app["App"]
    direction TB
    store["App state"]
    shell["App shell & UI kit"]
  end
  subgraph pages["Pages"]
    direction TB
    p_overview["Overview"]
    p_plan["Race plan"]
    p_prediction["Prediction"]
    p_tests["Tests & uploads"]
    p_target["Target"]
    p_scenarios["Scenarios"]
    p_analytics["Analytics"]
    p_accuracy["Accuracy"]
    p_benchmarks["Benchmarks"]
    p_settings["Settings & data"]
    p_team["Team view"]
  end
  subgraph delivery["Docs & delivery"]
    direction TB
    whitepaper["White paper"]
    register["Assumptions register"]
    methodology["Methodology docs"]
    system_map["System map"]
    ci["CI checks"]
    pages_deploy["GitHub Pages"]
  end
  profile -->|"profile, division, goal"| workspace
  manual_tests -->|"typed tests"| records
  race_results -->|"finish + splits"| records
  watch_files -->|".fit bytes"| fit_decoder
  coros_api -.->|"activity files"| fit_decoder
  erg_csv -->|"CSV rows"| erg_import
  rulebook -->|"loads, distances"| standards
  published -->|"cited values"| benchmarks
  published -->|"open results data"| pyrox
  venue_data -->|"Roxzone metres"| venues
  fit_decoder -->|"laps, HR, speed"| fit_analysis
  fit_analysis -->|"tests + HR metrics"| records
  records -->|"HR metrics"| heart_rate
  heart_rate -->|"HR factors"| prediction
  erg_import -->|"station tests"| records
  records -->|"tests, races"| workspace
  pyrox -->|"benchmark JSON"| benchmarks
  workspace <-->|"save / load"| repository
  repository -.->|"swap DataRepository"| cloud
  workspace <-->|"backup / restore"| export
  repository <-->|"load · autosave"| store
  workspace -->|"active athlete"| store
  benchmarks -->|"built-in + imported"| store
  standards -->|"division standards"| plan
  venues -->|"venue Roxzone"| plan
  benchmarks -->|"field comparison"| analytics
  plan -->|"base plan"| prediction
  fatigue -->|"fatigue settings"| race
  prediction <-->|"calibrated plan"| race
  prediction -->|"each partner"| team
  prediction <-->|"tests in · range out"| store
  team -->|"doubles prediction"| store
  race -->|"live race plan"| store
  prediction -->|"daily snapshot"| accuracy
  team -->|"team snapshot"| accuracy
  workspace <-->|"snapshots, race results"| accuracy
  race -->|"fatigue cost"| analytics
  levers -->|"gain per minute"| analytics
  levers -->|"strategies"| target
  race -->|"solve through model"| target
  race -->|"evaluate plans"| scenarios
  prediction -->|"replay per day"| progress
  team -->|"team replay"| progress
  store -->|"live data"| p_overview
  store -->|"live data"| p_plan
  store -->|"live data"| p_prediction
  store -->|"live data"| p_tests
  store -->|"live data"| p_target
  store -->|"live data"| p_scenarios
  store -->|"live data"| p_analytics
  store -->|"live data"| p_accuracy
  store -->|"live data"| p_benchmarks
  store -->|"live data"| p_settings
  store -->|"live data"| p_team
  shell -.->|"provides"| store
  analytics -->|"top gains"| p_overview
  analytics -->|"charts"| p_analytics
  target -->|"required splits"| p_target
  scenarios -->|"comparison"| p_scenarios
  accuracy -->|"error by lead time"| p_accuracy
  accuracy -->|"team accuracy"| p_team
  progress -->|"finish over time"| p_overview
  progress -->|"team progress"| p_team
  fit_analysis -->|"lap preview"| p_tests
  store -->|"live numbers"| whitepaper
  register -->|"assumptions + log"| whitepaper
  fatigue -.->|"every setting documented"| register
  store -.->|"reads model version"| register
  methodology <-.->|"kept in step"| whitepaper
  system_map -.->|"coverage test"| ci
  whitepaper -.->|"engine change needs paper"| ci
  shell -->|"tests + build"| ci
  ci -->|"deploy main"| pages_deploy
  classDef source fill:#13202a,stroke:#4aa3c7,color:#e8eaed
  class profile,manual_tests,race_results,watch_files,coros_api,erg_csv,rulebook,published,venue_data source
  classDef transform fill:#1d1a2b,stroke:#9a86e8,color:#e8eaed
  class records,fit_decoder,fit_analysis,erg_import,pyrox transform
  classDef dataset fill:#132420,stroke:#3db39a,color:#e8eaed
  class workspace,repository,cloud,export dataset
  classDef reference fill:#1a2216,stroke:#8fbf5a,color:#e8eaed
  class standards,benchmarks,venues reference
  classDef model fill:#13192b,stroke:#5b8def,color:#e8eaed
  class plan,fatigue,race,prediction,heart_rate,team model
  classDef logic fill:#251a14,stroke:#e58a4e,color:#e8eaed
  class accuracy,analytics,levers,target,scenarios,progress logic
  classDef state fill:#1b1f24,stroke:#9aa1ab,color:#e8eaed
  class store,shell state
  classDef page fill:#14171b,stroke:#646b75,color:#e8eaed
  class p_overview,p_plan,p_prediction,p_tests,p_target,p_scenarios,p_analytics,p_accuracy,p_benchmarks,p_settings,p_team page
  classDef doc fill:#26210f,stroke:#e3b04b,color:#e8eaed
  class whitepaper,register,methodology,system_map doc
  classDef pipeline fill:#261519,stroke:#ef6b6b,color:#e8eaed
  class ci,pages_deploy pipeline
  classDef planned stroke-dasharray:5 4
  class coros_api,cloud planned
```

## Components

| Component | Lane | Type | What it does | Files |
| --- | --- | --- | --- | --- |
| Athlete profile | Sources | Source | Name, sex, division and goal time for each athlete (Danny, Diego) plus the doubles team. | (outside the repo) |
| Manual tests | Sources | Source | Run time trials, 8 x 1 km intervals, hybrid runs, station tests, stage simulations and custom tests, typed in on the Tests page. | (outside the repo) |
| Race & sim results | Sources | Source | Finish time and, when available, the 8 run splits, station times and Roxzone of real races and full simulations. | (outside the repo) |
| Watch files (.fit) | Sources | Source | Activity files from Garmin, COROS, Polar, Suunto or Wahoo: laps plus 1 Hz heart rate and speed. | (outside the repo) |
| COROS connector **(planned)** | Sources | Source | Planned: pull activities and laps straight from COROS instead of uploading files by hand. | (outside the repo) |
| Erg CSV | Sources | Source | Concept2 Logbook exports (or any CSV with date, time and distance) for SkiErg and RowErg pieces. | (outside the repo) |
| HYROX rulebook | Sources | Source | Official race structure: 8 x 1 km runs, 8 stations, loads and distances per division. | (outside the repo) |
| Published benchmarks | Sources | Source | Cited public data: HYROX, independent results analyses and peer-reviewed studies. Nothing invented. | (outside the repo) |
| Venue measurements | Sources | Source | Roxzone metres per station for each event, measured by the athlete or shared by others. | (outside the repo) |
| Record types | Ingest | Transform | The shape of a test, race, profile and prediction snapshot. Everything that enters the app is converted into these. | `src/engine/records.ts` |
| FIT decoder | Ingest | Transform | Reads session, lap and 1 Hz record messages from a .fit file, entirely in the browser. | `src/engine/fit.ts` |
| Watch file analysis | Ingest | Transform | Labels laps (run or station), measures aerobic decoupling, cardiac drift, run fade, run-after-station slowdown, steady heart rate, efficiency, heart-rate recovery and station heart rate, and turns the file into tests. | `src/engine/fitAnalysis.ts` |
| Erg import | Ingest | Transform | Detects CSV columns and turns SkiErg and Row pieces into station tests, with a preview before saving. | `src/engine/ergImport.ts` |
| Benchmark builder | Ingest | Transform | Offline Python script that builds an importable benchmark JSON from the open pyrox results dataset. | `scripts/pyrox_benchmarks.py` |
| Workspace | Data | Dataset | Everything saved: one data set per athlete (profile, tests, races, scenarios, prediction snapshots, custom benchmarks, venues, settings) plus the team. Versioned with migrations. | `src/storage/schema.ts` |
| Browser storage | Data | Dataset | Saves the workspace in this browser (localStorage). The app only talks to a DataRepository interface, so a cloud store can replace it. | `src/storage/repository.ts` |
| Cloud database **(planned)** | Data | Dataset | Planned: shared storage with sign-in (for example Supabase) so data syncs across devices and partners. | (outside the repo) |
| Export & backup | Data | Dataset | JSON backup and restore, and CSV exports of tests, races, predictions and race plans. | `src/storage/export.ts` |
| Race standards | Data | Reference data | Divisions, stations, loads and distances from the HYROX rulebook. | `src/engine/standards.ts` |
| Benchmark database | Data | Reference data | Sourced reference times, each labelled official, third-party, scientific or estimated. Imported data merges in. | `src/engine/benchmarks.ts` |
| Venue profiles | Data | Reference data | Roxzone metres per station for each event (Spain 26/27 included), each marked measured, shared or estimated. | `src/engine/venues.ts` |
| Race plan | Model core | Model | Builds a race plan: base run pace, station times, Roxzone, loads and pacing for one division. | `src/engine/plan.ts` |
| Fatigue model | Model core | Model | Three fatigue stores (legs, grip, systemic). Each segment adds load, part of it is kept between segments, and each segment slows by how sensitive it is to the current state. Defaults are model assumptions. | `src/engine/model.ts` |
| Race simulator | Model core | Model | Runs a plan through the race in order: 16 segment times plus Roxzone, with fatigue applied. | `src/engine/race.ts`, `src/engine/time.ts` |
| Prediction engine | Model core | Model | Turns tests and races into a calibrated plan: Riegel running fit, endurance factor, heart-rate factors, station scaling, personal fatigue from hybrid runs, race calibration, then a seeded Monte Carlo for the range. | `src/engine/prediction.ts`, `src/engine/random.ts`, `src/engine/index.ts` |
| Heart-rate model | Model core | Model | Turns watch-file heart rate into four bounded factors: durability (decoupling) slows late runs, station and run heart rate weight whole-body load (TRIMP), heart-rate recovery sets fatigue clearance, and speed per heartbeat updates an old running test. | `src/engine/heartRate.ts` |
| Doubles team | Model core | Model | Combines two athletes: runs at the slower partner's pace, station work split by who is faster, doubles station factor. | `src/engine/team.ts` |
| Accuracy snapshots | Analysis | Logic | Freezes each day's prediction, then compares every earlier snapshot with a real race result to measure error by how far ahead it was made. | `src/engine/accuracy.ts` |
| Analytics | Analysis | Logic | Fatigue cost, weaknesses against benchmarks, and the time saved per minute of improvement in each area. | `src/engine/analytics.ts` |
| Improvement levers | Analysis | Logic | Plan changes such as 5% faster running or a smaller station time, shared by Target and Analytics. | `src/engine/levers.ts` |
| Target solver | Analysis | Logic | Finds the pace, station and Roxzone times needed for a goal finish, solved through the full fatigue model. | `src/engine/target.ts` |
| Scenarios | Analysis | Logic | Saved race plans compared side by side, segment by segment. | `src/engine/scenarios.ts` |
| Progress replay | Analysis | Logic | Replays the prediction on each day a test or race was logged, using only the data known that day, plus the trend of each repeated test. | `src/engine/progress.ts` |
| App state | App | App | Holds the workspace in memory, recomputes the prediction, race plan, team and snapshots when data changes, and autosaves. | `src/state/store.tsx` |
| App shell & UI kit | App | App | Navigation, profile switcher, dark theme and shared inputs and charts used by every page. | `src/App.tsx`, `src/main.tsx`, `src/index.css`, `src/components/ui.tsx`, `src/components/chartTheme.ts` |
| Overview | Pages | Page | Predicted finish and range, progress over time, where the time goes, biggest gains and the next test to do. A new profile gets a three-step getting-started guide and a clear notice while the prediction still uses example data. | `src/views/Overview.tsx`, `src/components/FirstRunGuide.tsx`, `src/components/firstRun.ts`, `src/components/ProgressPanel.tsx` |
| Race plan | Pages | Page | Every segment editable, linked to tests by default, with venue Roxzone and fatigue controls. | `src/views/Calculator.tsx`, `src/components/RoxzonePanel.tsx` |
| Prediction | Pages | Page | Optimistic, realistic and conservative times and how they were built. | `src/views/Prediction.tsx` |
| Tests & uploads | Pages | Page | Log tests and races, upload watch files and erg CSVs. | `src/views/Testing.tsx`, `src/components/FitImportPanel.tsx` |
| Target | Pages | Page | What it takes to hit a finish time. | `src/views/Target.tsx` |
| Scenarios | Pages | Page | Saved plans and comparisons. | `src/views/Scenarios.tsx` |
| Analytics | Pages | Page | Fatigue, weaknesses and where time is won. | `src/views/Analytics.tsx` |
| Accuracy | Pages | Page | Saved predictions against real results. | `src/views/Accuracy.tsx` |
| Benchmarks | Pages | Page | Reference times with their sources. | `src/views/Benchmarks.tsx` |
| Settings & data | Pages | Page | Profile, export and import, and every model assumption. | `src/views/DataSettings.tsx` |
| Team view | Pages | Page | D-Molition doubles prediction, team progress over time, work split and team accuracy. | `src/views/Team.tsx` |
| White paper | Docs & delivery | Docs | Plain-language explanation of every calculation, shown with the athlete's own live numbers. | `src/whitepaper/WhitePaper.tsx` |
| Assumptions register | Docs & delivery | Docs | Every model setting with its source label, plus the dated change log that sets the model version. | `src/whitepaper/register.ts` |
| Methodology docs | Docs & delivery | Docs | Developer write-up of the model and the working rules for anyone (or any agent) changing the code. | `docs/METHODOLOGY.md`, `README.md`, `CLAUDE.md` |
| System map | Docs & delivery | Docs | This diagram. Defined in code, drawn in the app and exported to Mermaid; tests keep it in step with the repository. | `src/architecture/graph.ts`, `src/architecture/mermaid.ts`, `src/views/Architecture.tsx`, `docs/ARCHITECTURE.md`, `scripts/architecture.ts` |
| CI checks | Docs & delivery | Pipeline | On every push and pull request: white paper check, unit tests and a production build. | `.github/workflows/deploy.yml`, `scripts/check-whitepaper.sh` |
| GitHub Pages | Docs & delivery | Pipeline | The live app, deployed from main after CI passes. | (outside the repo) |
