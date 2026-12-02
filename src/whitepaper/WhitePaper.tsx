import type { ReactNode } from 'react'
import { useStore } from '../state/store'
import { formatDuration, formatPace } from '../engine/time'
import { STATION_IDS, STATION_META } from '../engine/standards'
import { IMBALANCE_PENALTY } from '../engine/team'
import { GENERIC_ROXZONE_M_PER_STATION } from '../engine/venues'
import { PROGRESS_MAX_POINTS, PROGRESS_MONTE_CARLO_RUNS, progressDates } from '../engine/progress'
import { EASY_LAP_FACTOR, HR_RECOVERY_MIN_PEAK } from '../engine/fitAnalysis'
import { HR_MODEL } from '../engine/heartRate'
import { CHANGELOG, OTHER_ASSUMPTIONS, PARAM_DOCS, type Kind } from './register'
import type { FatigueModelParams } from '../engine/model'

const SECTIONS = [
  ['what', 'What the prediction is'],
  ['race', 'The race'],
  ['running', 'Running pace from your tests'],
  ['endurance', 'Endurance factor'],
  ['stations', 'Station times'],
  ['fatigue', 'The fatigue model'],
  ['personal', 'Personalising fatigue'],
  ['watch', 'Watch files and heart rate'],
  ['calibration', 'Learning from races'],
  ['range', 'The likely range'],
  ['roxzone', 'Roxzone'],
  ['team', 'Doubles team'],
  ['target', 'Targets and biggest gains'],
  ['quality', 'Data confidence'],
  ['accuracy', 'Measuring accuracy'],
  ['register', 'Assumptions register'],
  ['limits', 'Limitations'],
  ['sources', 'Sources'],
] as const

const KIND_LABEL: Record<Kind, string> = { standard: 'Race standard', source: 'Published source', assumption: 'Model assumption' }

function S({ id, n, children }: { id: string; n: number; children: ReactNode }) {
  const title = SECTIONS.find((s) => s[0] === id)![1]
  return (
    <section id={`wp-${id}`} className="wp-sec">
      <h2><span className="wp-n">{n}</span>{title}</h2>
      {children}
    </section>
  )
}
const F = ({ children }: { children: ReactNode }) => <pre className="wp-formula">{children}</pre>
const You = ({ children }: { children: ReactNode }) => <div className="wp-you"><span className="wp-you-tag">Your numbers</span>{children}</div>
const Tag = ({ kind }: { kind: Kind }) => <span className={`wp-kind ${kind}`}>{KIND_LABEL[kind]}</span>

function fmtEffect(sec: number): string {
  if (Math.abs(sec) < 1) return 'no change'
  return `${sec > 0 ? '+' : '-'}${formatDuration(Math.abs(sec))}`
}

function fmtParam(v: unknown): string {
  if (typeof v === 'number') return String(v)
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    if ('legs' in o) return `legs ${o.legs}, grip ${o.grip}, systemic ${o.systemic}`
    return `${Object.keys(o).length} values (per segment)`
  }
  return String(v)
}

export function WhitePaper() {
  const { data, prediction: p, workspace } = useStore()
  const m = p.plan.model
  const r = p.realistic
  const name = data.profile.name || 'you'
  const latest = CHANGELOG[0]
  // worked example: the run slowed most by fatigue
  const ex = [...r.runs].sort((a, b) => b.fatiguePct - a.fatiguePct)[0]
  const exMult = p.plan.controls.globalFatigue * p.plan.controls.runFatigue * p.plan.athlete.fatigueSensitivity * (p.plan.athlete.runTransitionFactor[ex.index] ?? 1)
  const sus = m.susceptibility.run
  const fb = ex.fatigueBefore
  const days = progressDates(data.tests, data.races)
  const tested = STATION_IDS.filter((id) => p.stations[id].source !== 'manual').length

  return (
    <div className="wp">
      <header className="wp-head card">
        <div>
          <div className="eyebrow">White paper · version {latest.version} · updated {latest.date}</div>
          <h1>How HYROX Performance Lab predicts a race</h1>
          <p className="muted">
            This explains every number in the app: what goes in, the formula, and what is a published standard versus our own assumption.
            Boxes marked <span className="wp-you-tag inline">Your numbers</span> are calculated live from {name}'s data, so they always match what the app shows.
          </p>
        </div>
        <nav className="wp-toc" aria-label="Contents">
          {SECTIONS.map(([id, t], i) => <a key={id} href={`#wp-${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`wp-${id}`)?.scrollIntoView({ behavior: 'smooth' }) }}>{i + 1}. {t}</a>)}
        </nav>
      </header>

      <article className="card wp-body">
        <S id="what" n={1}>
          <p>The prediction is a <strong>model</strong>: a set of rules that turns your test results into a race time. It is not a measurement and it is not a guarantee. It is useful because every step is written down, so you can see why the number moves and which test would change it most.</p>
          <p>Three kinds of input are used, and they are labelled throughout:</p>
          <ul>
            <li><Tag kind="standard" /> official HYROX race distances, weights and order.</li>
            <li><Tag kind="source" /> a formula or figure from published research or a named dataset.</li>
            <li><Tag kind="assumption" /> our own estimate where no good published number exists. These are editable in Settings and listed in section 16.</li>
          </ul>
          <p>The flow is: <strong>tests → fresh ability</strong> (how fast you are when not tired) → <strong>fatigue model</strong> (how much each segment slows you given what came before) → <strong>race time</strong> → <strong>range</strong> (how sure we are).</p>
        </S>

        <S id="race" n={2}>
          <p>A HYROX race is 8 runs of 1 km, each followed by a station, in a fixed order: {STATION_IDS.map((id) => STATION_META[id].name).join(', ')}. Between the run and the station you pass through the Roxzone. <Tag kind="standard" /></p>
          <F>finish = sum of 8 run times + sum of 8 station times + Roxzone time</F>
          <p>Each run and station time is its <em>fresh</em> time made slower by fatigue:</p>
          <F>{'segment time = fresh time x (1 + fatigue slowdown %) + planned rest'}</F>
          <You>{name}: {formatDuration(r.totals.runSec)} running + {formatDuration(r.totals.stationSec)} stations + {formatDuration(r.totals.roxzoneSec)} Roxzone = <strong>{formatDuration(r.totals.totalSec, { forceHours: true })}</strong> ({p.plan.division.name}).</You>
        </S>

        <S id="running" n={3}>
          <p>Your running tests are converted to the pace you could hold over {m.runReferenceDistanceKm} km, because eight 1 km runs inside a long race behave like a long run, not a sprint. The conversion uses the <strong>Riegel formula</strong> <Tag kind="source" />:</p>
          <F>{`time at distance B = time at distance A x (B / A) ^ b      (default b = ${m.defaultRiegelExponent})`}</F>
          <p>With two or more time trials at different distances, <em>b</em> is fitted to you (kept between 1.01 and 1.15). A low <em>b</em> means you hold speed well over distance. Interval sessions (8 x 1 km) add an estimate: their average pace plus {m.intervalToRacePct}% (rest makes intervals faster than continuous running) <Tag kind="assumption" />. When several estimates exist, they are averaged with weights (a fitted curve counts double).</p>
          <You>
            {p.running.estimates.length ? (
              <ul>{p.running.estimates.map((e, i) => <li key={i}>{e.source}: {formatPace(e.paceSec)} (weight {e.weight})</li>)}</ul>
            ) : <p>No running tests yet, so the manual estimate is used.</p>}
            Fresh race pace: <strong>{formatPace(p.running.freshPaceSec)}</strong>. Riegel b = {p.running.riegelExponent.toFixed(3)} {p.running.riegelFitted ? '(fitted to your tests)' : '(default)'}.
          </You>
        </S>

        <S id="endurance" n={4}>
          <p>The endurance factor sets how fast whole-body (systemic) fatigue builds for you. 1.00 is the model default; 1.20 means it builds 20% faster. It combines up to three signals, multiplied together and averaged (geometric mean) <Tag kind="assumption" />:</p>
          <F>{`from Riegel:      (b - 1) / (${m.defaultRiegelExponent} - 1)                 limits 0.6 - 1.6
from intervals:   1 + (fade% - 3) / 10                   limits 0.7 - 1.5
from watch files: 1 + (decoupling% - ${HR_MODEL.typicalDecouplingPct}) / ${Math.round(1 / HR_MODEL.durabilityEnduranceSlope)}             limits ${HR_MODEL.durabilityEnduranceLimits.join(' - ')}`}</F>
          <p>The watch-file decoupling is pooled over your latest watch files and also slows your late runs directly (section 8).</p>
          <You>
            Endurance factor <strong>{p.running.enduranceFactor.toFixed(2)}x</strong>
            {p.running.intervalDecayPct != null && <> · interval fade {p.running.intervalDecayPct.toFixed(1)}%</>}
            {p.running.decouplingPct != null && <> · watch decoupling {p.running.decouplingPct.toFixed(1)}%</>}
            {p.running.intervalDecayPct == null && p.running.decouplingPct == null && !p.running.riegelFitted && <> (no endurance data yet, so the default is used)</>}
          </You>
        </S>

        <S id="stations" n={5}>
          <p>Each station's fresh time comes from your latest test of that station. If you tested a different weight or distance from the race standard, it is rescaled <Tag kind="assumption" />:</p>
          <F>{`fresh time = test time x (race amount / test amount) ^ q
                     x (race weight / test weight) ^ w
q and w are set per station (section 16).
A test done tired is reduced by ${m.fatiguedTestPenaltyPct}%.`}</F>
          <p>Untested stations use the manual estimate on the Prediction page. A multi-stage benchmark workout can also supply station times (section 7).</p>
          <You>
            {tested}/8 stations from tests.
            <ul className="wp-cols">{STATION_IDS.map((id) => <li key={id}>{STATION_META[id].name}: {formatDuration(p.stations[id].baseSec)} <span className="muted">({p.stations[id].source === 'test' ? `test ${p.stations[id].testDate}` : p.stations[id].source === 'simulation' ? 'benchmark workout' : 'manual estimate'})</span></li>)}</ul>
          </You>
        </S>

        <S id="fatigue" n={6}>
          <p>Fatigue is tracked as three numbers that rise and fall through the race <Tag kind="assumption" />:</p>
          <ul>
            <li><strong>Legs</strong>: built by sled push, lunges, burpee broad jumps. Clears fastest.</li>
            <li><strong>Grip</strong>: built by sled pull, farmers carry, SkiErg, row.</li>
            <li><strong>Systemic</strong> (whole body): built by everything, barely clears during a race.</li>
          </ul>
          <p>Three rules, applied segment by segment in race order:</p>
          <F>{`1. Carry over:  fatigue = fatigue x retention ^ recovery capacity
                retention: legs ${m.retention.legs}, grip ${m.retention.grip}, systemic ${m.retention.systemic}
2. Slow down:   slowdown % = sum of (sensitivity x fatigue) over the 3 types
                             x your multipliers            (max ${m.maxSlowdownPct}%)
3. Add load:    fatigue = fatigue + load per minute x minutes worked x intensity
                (systemic load also x your endurance factor)`}</F>
          <p>"Your multipliers" are the fatigue sliders on the Race plan page (normally 1) and your personal fatigue sensitivity (section 7). Running faster than your base pace raises the load by (base pace / actual pace)^{m.intensityExponent}. Rest during breaks lets some fatigue clear. In doubles, each partner only loads for their own share of the work.</p>
          <p>The load and sensitivity numbers were hand-tuned so a typical athlete shows the pattern seen in studies: the runs after the sled push, burpee broad jumps and lunges are among the slowest, and late runs drift slower. They are not fitted to a large dataset, which is why your own hybrid tests and races matter.</p>
          <You>
            Worked example, {ex.name} (your most slowed run). Fatigue on arrival: legs {fb.legs.toFixed(2)}, grip {fb.grip.toFixed(2)}, systemic {fb.systemic.toFixed(2)}.
            <F>{`slowdown = (${sus.legs} x ${fb.legs.toFixed(2)} + ${sus.grip} x ${fb.grip.toFixed(2)} + ${sus.systemic} x ${fb.systemic.toFixed(2)}) x ${exMult.toFixed(2)} = ${ex.fatiguePct.toFixed(1)}%
time     = ${formatDuration(ex.baseSec)} fresh x ${(1 + ex.fatiguePct / 100).toFixed(3)} = ${formatDuration(ex.timeSec)}`}</F>
          </You>
        </S>

        <S id="personal" n={7}>
          <p><strong>Hybrid runs.</strong> A 1 km run straight after a station shows how much that station really slows you. It is compared with what the model expects for a fresh athlete doing that station:</p>
          <F>{`factor = your slowdown % / model's expected slowdown %        (limits 0.25 - 3)
fatigue sensitivity = (geometric mean of factors) ^ (n / (n + 2))`}</F>
          <p>The power n/(n+2) pulls you toward the default while you have few tests <Tag kind="assumption" />. Each run also keeps its own factor relative to that average.</p>
          <p><strong>Benchmark workout</strong> (e.g. 5 stages: run + SkiErg, run + sled push, ...). Enter the splits by hand, or upload the watch file with a lap press for every run and station: it is read straight into a benchmark workout (section 8). The model removes the fatigue it expects at each position to recover fresh station times, then compares each run's slowdown with the model's, moving that run's factor 70% of the way (one session is only partial evidence) <Tag kind="assumption" />.</p>
          <You>
            Fatigue sensitivity <strong>{p.plan.athlete.fatigueSensitivity.toFixed(2)}x</strong>.
            {p.hybrid.length ? <ul>{p.hybrid.map((h) => <li key={h.afterStationId}>After {STATION_META[h.afterStationId].name}: you {h.observedPct.toFixed(1)}%, model {h.predictedPct.toFixed(1)}% → {h.factor.toFixed(2)}x</li>)}</ul> : ' No hybrid runs yet.'}
            {p.simulation && <> Benchmark workout {p.simulation.date}, {p.simulation.stages} stages.</>}
          </You>
        </S>

        <S id="watch" n={8}>
          <p>A .fit file from your watch is read in the browser (nothing is uploaded). Laps are labelled as runs (from speed and distance) and stations (in race order when the pattern alternates). Four measures are calculated:</p>
          <ul>
            <li><strong>Aerobic decoupling</strong>: speed per heartbeat in the first half of the session vs the second. Under 5% is a common coaching mark of good durability <Tag kind="source" />.</li>
            <li><strong>Cardiac drift</strong>: the same idea from lap averages, first two vs last two run laps.</li>
            <li><strong>Run fade</strong>: pace of the last two run laps vs the first two.</li>
            <li><strong>Run after station</strong>: each run straight after a station vs your first run.</li>
          </ul>
          <p>What is saved depends on the session:</p>
          <ul>
            <li><strong>Benchmark workout</strong>: laps going run, SkiErg, run, sled push... in race order (short lap presses without distance count as rest) become one benchmark workout. Each run is scaled to the race distance; each station time is the lap time. That gives fatigued station times and real run-after-station slowdown, which section 7 turns into fresh station times and personal fatigue factors. The average heart rate of each station and run is stored with it.</li>
            <li><strong>Other sessions with stations</strong>: each run straight after a station becomes a hybrid-run test.</li>
            <li><strong>Run reps with recoveries</strong> (a rest lap or a jog lap between fast laps): an interval test from the fast laps only. Laps more than {Math.round((EASY_LAP_FACTOR - 1) * 100)}% slower than your fast laps count as easy (warm-up, cool-down or jog recovery) and are left out <Tag kind="assumption" />.</li>
            <li><strong>A continuous run</strong>, even when the watch splits it into 1 km auto-laps: no interval test, because easy pace says nothing about race pace. Only decoupling and drift are kept. One slow lap (a hill) is not taken for a recovery; it needs a repeating fast, slow, fast, slow pattern.</li>
          </ul>
          <h3 className="sub-h">How heart rate changes your prediction</h3>
          <p>Heart rate shows how hard your body works for a given output, so it says things a stopwatch cannot. Four signals from your watch files change the prediction. Each has limits, counts less while you have few files, and switches off when its data is missing. Files older than {HR_MODEL.windowDays} days are ignored; newer files count more (half-life {HR_MODEL.halfLifeDays} days) <Tag kind="assumption" />.</p>
          <p><strong>Your maximum heart rate</strong> is the highest heart rate in your files from the last year, the same method as the large marathon study below <Tag kind="source" />. If your files never include a truly maximal effort, it is underestimated. Resting heart rate is not in the files, so {HR_MODEL.restingHr} bpm is assumed <Tag kind="assumption" />.</p>
          <ol>
            <li>
              <strong>Durability (aerobic decoupling).</strong> When heart rate climbs while speed stays the same, you are losing durability. In 82,303 marathon runners, the point where heart rate and speed came apart marked where pace started to fall, and adding it to a fitness-only model cut prediction error from 6.45% to 5.85% (Smyth et al. 2022) <Tag kind="source" />. Your decoupling is the weighted average of your latest three files. A file counts fully when it is a steady effort ({HR_MODEL.steadyBandPctMax[0]}-{HR_MODEL.steadyBandPctMax[1]}% of max heart rate, at least {HR_MODEL.steadyMinMinutes} minutes, halves within {HR_MODEL.steadySpeedTolerancePct}% of each other in speed); a tempo or progression run is left out when you have a steady one, and otherwise counts {HR_MODEL.unsteadyWeight * 100}%, because a speed-up hides drift <Tag kind="assumption" />. It then does two things <Tag kind="assumption" />:
              <F>{`late-run fatigue:   D = 1 + (decoupling% - ${HR_MODEL.typicalDecouplingPct}) / ${Math.round(1 / HR_MODEL.durabilityRunSlope)}    limits ${HR_MODEL.durabilityRunLimits.join(' - ')}
                    run i (1-8) fatigue x D ^ ((i - 1) / 3.5): run 1 untouched, run 8 about D squared
endurance factor:   1 + (decoupling% - ${HR_MODEL.typicalDecouplingPct}) / ${Math.round(1 / HR_MODEL.durabilityEnduranceSlope)}    limits ${HR_MODEL.durabilityEnduranceLimits.join(' - ')}  (section 4)`}</F>
              With n files, D is pulled toward 1 (D ^ (n / (n + 1))). Measured run fatigue (hybrid runs, benchmark workout runs) is better evidence than a heart-rate proxy, so with k such runs D counts only D ^ (2 / (k + 2)).
            </li>
            <li>
              <strong>Heart-rate cost of each station and run.</strong> Average heart rate on each station and on the runs after run 1, in benchmark workouts and other sessions with stations, as a share of your heart-rate reserve. Training load rises steeply with intensity; Banister's training impulse (TRIMP) weights each minute by e^(1.92 x reserve) <Tag kind="source" />. The reference is an average HYROX: median 171 bpm with a 185 bpm maximum in Brandt et al. (2025) <Tag kind="source" />, which is {Math.round(HR_MODEL.referenceReserve * 100)}% of reserve with a {HR_MODEL.restingHr} bpm rest <Tag kind="assumption" />. A segment you do near your maximum adds more whole-body fatigue than one you control:
              <F>{`whole-body load of segment x e^(${HR_MODEL.trimpExponent} x (your reserve - ${HR_MODEL.referenceReserve.toFixed(3)}))    limits ${HR_MODEL.costLimits.join(' - ')}, pulled toward 1 with few sessions`}</F>
            </li>
            <li>
              <strong>Heart-rate recovery.</strong> After a hard effort (at least {Math.round(HR_RECOVERY_MIN_PEAK * 100)}% of max) followed by a rest or jog lap of 60 s or more: heart rate at the end of the effort minus heart rate 60 s later. Faster recovery is a marker of better fitness (Buchheit 2014; Daanen et al. 2012) <Tag kind="source" />. It scales how much fatigue clears between segments <Tag kind="assumption" />:
              <F>{`recovery x (1 + (drop bpm - ${HR_MODEL.typicalRecoveryBpm}) / ${Math.round(1 / HR_MODEL.recoverySlope)})    limits ${HR_MODEL.recoveryLimits.join(' - ')}`}</F>
            </li>
            <li>
              <strong>Aerobic fitness trend.</strong> Speed per heartbeat on steady runs ({HR_MODEL.efficiencyBandPctMax[0]}-{HR_MODEL.efficiencyBandPctMax[1]}% of max) improves as aerobic fitness improves (Friel's efficiency factor; Buchheit 2014) <Tag kind="source" />. When your running test is at least {HR_MODEL.trendMinGapDays} days older than your steady runs of the last {HR_MODEL.trendRecentDays} days, the change since the test (runs within {HR_MODEL.trendBaselineDays} days of it) moves fresh pace by half that change, at most {HR_MODEL.trendLimit * 100}% <Tag kind="assumption" />. Heat, hills and wind also move this number, which is why only half counts.
            </li>
          </ol>
          <You>
            {p.heartRate.hrMaxBpm ? <>Maximum heart rate used: <strong>{p.heartRate.hrMaxBpm} bpm</strong>. </> : 'No heart-rate maximum yet. '}
            {p.heartRate.durability ? <>Durability: {p.heartRate.durability.detail} → late-run fatigue x{p.plan.athlete.runDurability?.toFixed(2) ?? '1.00'}, {fmtEffect(p.heartRate.effectSec.durability)}. </> : 'No steady run with heart rate yet, so durability uses the default. '}
            {Object.keys(p.heartRate.cost).length ? (
              <>Heart-rate cost ({fmtEffect(p.heartRate.effectSec.cost)}):
                <ul>{Object.entries(p.heartRate.cost).map(([k, v]) => <li key={k}>{k === 'run' ? 'Runs' : STATION_META[k as keyof typeof STATION_META].name}: {v!.detail} → load x{v!.factor.toFixed(2)}</li>)}</ul>
              </>
            ) : 'No station heart rate from a hybrid session yet. '}
            {p.heartRate.recovery ? <>Recovery: {p.heartRate.recovery.detail} → x{p.heartRate.recovery.factor.toFixed(2)}, {fmtEffect(p.heartRate.effectSec.recovery)}. </> : 'No heart-rate recovery measured yet (needs rest or jog laps after hard reps). '}
            {p.heartRate.trend ? <>Fitness trend: {p.heartRate.trend.detail} → fresh pace x{p.heartRate.trend.factor.toFixed(3)}, {fmtEffect(p.heartRate.effectSec.trend)}. </> : ''}
            In total heart rate moves your prediction by <strong>{fmtEffect(p.heartRate.effectSec.total)}</strong>.
          </You>
          <You>{data.tests.filter((t) => t.fit).length} watch file(s) saved.</You>
        </S>

        <S id="calibration" n={9}>
          <p>Each logged race or full simulation is compared with what the model would have predicted for it. The differences become correction factors:</p>
          <F>{`weight = 0.5 ^ (age in days / 180) x (0.7 if simulation) x (0.5 if another division)
correction = 1 + (weighted average ratio - 1) x n / (n + 1)`}</F>
          <p>With run splits, the drift between your first run and the rest corrects fatigue; with run and station totals, running, stations and Roxzone are corrected separately; with only a finish time, running and stations share one correction. The n/(n+1) term means one race moves the model half way <Tag kind="assumption" />.</p>
          <You>{p.calibration.applied ? <>Running x{p.calibration.runFactor.toFixed(3)}, stations x{p.calibration.stationFactor.toFixed(3)}, Roxzone x{p.calibration.roxzoneFactor.toFixed(3)}, fatigue x{p.calibration.fatigueFactor.toFixed(3)} from {p.calibration.n} result(s).</> : 'No races logged yet, so no calibration.'}</You>
        </S>

        <S id="range" n={10}>
          <p>The app simulates 300 races, each time nudging every input by a random amount that reflects how well it is measured, and reports the spread <Tag kind="assumption" />:</p>
          <F>{`running pace   ±2% (two+ time trials), ±3.5% (one test), ±6% (none)
station time   ±4% (tested), ±6% (benchmark workout), ±12% (estimate)
fatigue        ±15-30% depending on hybrid data
Roxzone        ±20%
all spreads shrink by 1 / sqrt(1 + races logged)`}</F>
          <p>"Optimistic" is the time 1 in 10 simulated races beat; "conservative" is the time 1 in 10 were slower than. This shows uncertainty from your inputs; it is not a validated statistical confidence interval.</p>
          <You>{formatDuration(p.optimisticSec, { forceHours: true })} to {formatDuration(p.conservativeSec, { forceHours: true })}, middle {formatDuration(r.totals.totalSec, { forceHours: true })}.</You>
        </S>

        <S id="roxzone" n={11}>
          <p>Roxzone is the walking and jogging between run lane and station. It differs by venue, and HYROX does not publish venue distances. You can enter it two ways:</p>
          <F>{`Direct times:  (entry + exit + transition) x 8 + congestion
Venue metres:  metres / 1000 x Roxzone pace + set-up per station, + congestion
Roxzone pace:  your run pace + ${m.roxzonePacePenaltyPct}% unless you set one`}</F>
          <p>Spanish venues without measurements use {GENERIC_ROXZONE_M_PER_STATION} m per station <Tag kind="assumption" />. Reference: athletes in a third-party analysis of one non-Spanish event spent about 4-7 minutes in Roxzone depending on finish time <Tag kind="source" />.</p>
          <You>{formatDuration(r.totals.roxzoneSec)} Roxzone in the prediction.</You>
        </S>

        <S id="team" n={12}>
          <p>The team prediction ({workspace.team.name}) is built from both partners' own predictions:</p>
          <ul>
            <li><strong>Runs</strong>: you run together, so each km goes at the slower partner's pace at that point, after their own fatigue.</li>
            <li><strong>Stations</strong>: work is shared. The recommended split gives both partners the same working time, so the faster one does more:</li>
          </ul>
          <F>{`A's share = B's solo time / (A's solo + B's solo)
pair time  = 2 x A x B / (A + B)                  (the harmonic mean)
station    = pair time x ${m.doublesStationFactor} (doubles factor)
uneven split adds ${IMBALANCE_PENALTY} x work imbalance`}</F>
          <p>Each partner's solo times are first rescaled to the team division's weights. Fatigue uses the more fatigue-prone partner's settings. The range uses the partners' average uncertainty. The doubles factor and the uneven-split cost are assumptions, not fitted to doubles race data <Tag kind="assumption" />.</p>
        </S>

        <S id="target" n={13}>
          <p><strong>Target</strong>: for a goal time, the app searches (by bisection) for the smallest improvement that reaches it, running the full race model each time, so knock-on effects are included: a faster sled push also means less tired legs on the next run. Several strategies are solved (everything equally, running only, stations only, weaknesses first, fatigue resistance, and combinations).</p>
          <p><strong>Biggest gains</strong>: for each area, the race time saved if that area's own time drops by one minute. It is usually more than a minute, because less fatigue speeds up what follows.</p>
        </S>

        <S id="quality" n={14}>
          <p>The data-confidence score (0-100) adds points for what you have measured <Tag kind="assumption" />:</p>
          <F>{`two+ running time trials 25 (one: 15) · intervals 5 · each tested station 5
hybrid runs and benchmark workout up to 15 · races up to 15 · minus up to 15 for tests over 120 days old
Low < 25 ≤ Fair < 50 ≤ Good < 75 ≤ High`}</F>
          <You>{p.dataQuality.label}, {p.dataQuality.score}/100.</You>
        </S>

        <S id="accuracy" n={15}>
          <p>The app saves its prediction automatically: once a day when anything that affects it changes, and at least once a week when you open the app. You can also save one by hand. Each snapshot stores the date, the model version (this white paper's version), the division, the finish time and range, all 16 segments with their ranges, the data-confidence score and how many tests and races it was built from. The team prediction is saved the same way.</p>
          <p>When a race result is logged, every snapshot from the 6 months before it (same division) is paired with the result:</p>
          <F>{`error      = predicted - actual         (positive = the model was too slow)
avg error  = average of |error|, in time and % of the result
bias       = average of error           (does the model lean one way?)
in range   = share of results between the optimistic and conservative times (should be about 80%)`}</F>
          <p>These are shown for the last prediction before each race, and separately for predictions made in race week, 2-4 weeks, 1-2 months and 2-6 months ahead, so you can see how early the prediction becomes reliable. Results are also split by model version, to check whether changes helped, and by segment when a race is logged with splits.</p>
          <p>A caveat: with two athletes and a few races a season, this measures how far off the model is and which way it leans. It cannot statistically prove accuracy; that needs many more races. All snapshots can be exported as CSV for a fuller study.</p>
          <You>{data.predictions.length} prediction(s) saved for {name}, {data.races.length} result(s) logged. Team: {workspace.teamSnapshots.length} prediction(s), {workspace.teamResults.length} result(s).</You>
          <p><strong>Progress over time</strong> (Overview and team page): the snapshots above record what the app said on each day, but they only start when you start using it, and they change when the model changes. The progress line instead re-runs today's model for every day on which you logged a test or race, using only what you had logged by then, and that day as "today" for how old each test is <Tag kind="assumption" />:</p>
          <F>{`finish on day D = full prediction from tests and races dated on or before D
team on day D   = both partners replayed to day D, combined with the doubles model (section 12)
test trend      = (latest result - first result) / first result, for tests logged twice or more`}</F>
          <p>So a test added later never changes an earlier point, and the line moves only because your results moved. The last {PROGRESS_MAX_POINTS} days with data are shown, each with {PROGRESS_MONTE_CARLO_RUNS} simulated races instead of 300, so the shaded range is a guide. Tests are grouped as on the Tests page: the same kind and distance, or the same station.</p>
          <You>{days.length >= 2 ? `${name}: ${days.length} days with data, from ${days[0]} to ${days[days.length - 1]}.` : `${name} has data on ${days.length} day(s); a second day starts the line.`}</You>
        </S>

        <S id="register" n={16}>
          <p>Every model setting, its current value, and what kind of number it is. Edit them in Settings; this table always shows the live values.</p>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Setting</th><th>Value</th><th>Kind</th><th>Meaning</th></tr></thead>
              <tbody>
                {(Object.keys(PARAM_DOCS) as (keyof FatigueModelParams)[]).map((k) => (
                  <tr key={k}><td className="strong">{PARAM_DOCS[k].label}</td><td className="mono small">{fmtParam(m[k])}</td><td><Tag kind={PARAM_DOCS[k].kind} /></td><td className="small">{PARAM_DOCS[k].text}</td></tr>
                ))}
                {OTHER_ASSUMPTIONS.map((a) => (
                  <tr key={a.label}><td className="strong">{a.label}</td><td className="mono small">{a.value}</td><td><Tag kind={a.kind} /></td><td className="small">{a.text}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </S>

        <S id="limits" n={17}>
          <ul>
            <li>The fatigue numbers are hand-tuned, not fitted to a large dataset. Your hybrid tests and races correct them for you.</li>
            <li>Per-station split benchmarks for other athletes could not be sourced, so "weakness" is judged by fatigue cost, not by comparison with others.</li>
            <li>No official Roxzone distances exist; Spanish venues use an estimate until you measure them.</li>
            <li>Mixed Doubles weights are a placeholder (Men's Open).</li>
            <li>The doubles model combines two individuals; it has not been checked against real doubles results.</li>
            <li>Race-day factors (heat, crowding, nerves, pacing mistakes) are only covered by the range and the congestion setting.</li>
          </ul>
        </S>

        <S id="sources" n={18}>
          <ul>
            <li>HYROX 25/26 Singles and Doubles Rulebooks R1: race order, distances and weights.</li>
            <li>Riegel, P. S. (1981). Athletic records and human endurance. American Scientist 69(3).</li>
            <li>Brandt et al. (2025), Frontiers in Physiology 16:1519240. Simulated HYROX race, n = 11: runs 5, 6 and 8 were slowest.</li>
            <li>Box Life Magazine, 700,000 HYROX results analysed (data: pyrox-client): finish-time medians by division, linked on the Benchmarks page.</li>
            <li>Roxzone times by finish bracket: third-party analysis of one event (Utrecht, n = 825).</li>
            <li>Aerobic decoupling (Pa:HR), the 5% guideline and the efficiency factor: widely used endurance coaching metrics (Friel, TrainingPeaks).</li>
            <li>Smyth, B., Maunder, E., Meyler, S., Hunter, B., Muniz-Pumares, D. (2022). Decoupling of internal and external workload during a marathon: an analysis of durability in 82,303 recreational runners. Sports Medicine 52. Brandt et al. (2025) also report HYROX heart rate: median average 171 bpm and maximum 185 bpm, with about 80% of the race at "very hard" intensity.</li>
            <li>Banister, E. W. (1991). Modeling elite athletic performance. In: Physiological Testing of Elite Athletes. Training impulse (TRIMP) weighting e^(1.92 x).</li>
            <li>Buchheit, M. (2014). Monitoring training status with HR measures: do all roads lead to Rome? Frontiers in Physiology 5:73. Daanen, H. A. et al. (2012). A systematic review on heart-rate recovery to monitor changes in training status in athletes. IJSPP 7(3).</li>
            <li>FIT file format: Garmin FIT SDK protocol (public).</li>
          </ul>
        </S>

        <section className="wp-sec">
          <h2>Change log</h2>
          {CHANGELOG.map((c) => (
            <div key={c.version} className="list-row" style={{ alignItems: 'flex-start' }}>
              <span><strong>v{c.version}</strong> <span className="muted small">{c.date}</span></span>
              <ul className="plain small" style={{ textAlign: 'right' }}>{c.changes.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          ))}
        </section>
      </article>
    </div>
  )
}
