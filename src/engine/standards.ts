/**
 * HYROX race structure and division standards.
 *
 * Sources (retrieved 2026-12-01):
 *  - HYROX 25/26 Singles Rulebook R1 (PDF), sections 1, 8, 9.
 *    https://hyroxdach.com/wp-content/uploads/2025/06/25_26-Singles-Rulebook_en_R1.pdf
 *  - HYROX 25/26 Doubles Rulebook R1 (PDF), sections 4, 6, 8, 9.
 *    https://hyrox.co.in/wp-content/uploads/2025/06/25-26-Doubles-Rulebook_en_R1.pdf
 *  - Official rulebook hub: https://hyrox.com/rulebook/
 *
 * Every value carries a `verification` flag:
 *  - 'rulebook'   : read verbatim from the rulebook text.
 *  - 'secondary'  : rulebook section could only be read through a summary / secondary publication;
 *                   matches widely published values but should be checked against the current rulebook.
 *  - 'unverified' : not found in the sources read; a configurable placeholder.
 * Standards are copied into each race plan, so the user can edit them if HYROX changes the rules.
 */

export const STATION_IDS = [
  'skierg',
  'sledPush',
  'sledPull',
  'burpeeBroadJump',
  'row',
  'farmersCarry',
  'sandbagLunges',
  'wallBalls',
] as const

export type StationId = (typeof STATION_IDS)[number]

export type Verification = 'rulebook' | 'secondary' | 'unverified'

export interface StationStandard {
  id: StationId
  name: string
  short: string
  unit: 'm' | 'reps'
  quantity: number
  /** Total load in kg (sled incl. sled; farmers = per hand; wall ball = ball mass). null = bodyweight / erg. */
  loadKg: number | null
  loadLabel: string
  extra?: string
  verification: Verification
}

export type DivisionId =
  | 'menOpen'
  | 'womenOpen'
  | 'menPro'
  | 'womenPro'
  | 'doublesMen'
  | 'doublesWomen'
  | 'doublesMixed'
  | 'doublesMenPro'
  | 'doublesWomenPro'

export interface DivisionStandard {
  id: DivisionId
  name: string
  format: 'singles' | 'doubles'
  runDistanceM: number
  stations: Record<StationId, StationStandard>
  notes: string[]
}

export const STATION_META: Record<StationId, { name: string; short: string; unit: 'm' | 'reps'; quantity: number }> = {
  skierg: { name: 'SkiErg', short: 'Ski', unit: 'm', quantity: 1000 },
  sledPush: { name: 'Sled Push', short: 'Push', unit: 'm', quantity: 50 },
  sledPull: { name: 'Sled Pull', short: 'Pull', unit: 'm', quantity: 50 },
  burpeeBroadJump: { name: 'Burpee Broad Jumps', short: 'BBJ', unit: 'm', quantity: 80 },
  row: { name: 'Row', short: 'Row', unit: 'm', quantity: 1000 },
  farmersCarry: { name: 'Farmers Carry', short: 'Farmers', unit: 'm', quantity: 200 },
  sandbagLunges: { name: 'Sandbag Lunges', short: 'Lunges', unit: 'm', quantity: 100 },
  wallBalls: { name: 'Wall Balls', short: 'WB', unit: 'reps', quantity: 100 },
}

interface Loads {
  sledPush: number
  sledPull: number
  farmers: number
  sandbag: number
  wallBall: number
  wallBallTarget: string
}

const LOADS = {
  women: { sledPush: 102, sledPull: 78, farmers: 16, sandbag: 10, wallBall: 4, wallBallTarget: '2.70 m target' },
  men: { sledPush: 152, sledPull: 103, farmers: 24, sandbag: 20, wallBall: 6, wallBallTarget: '3.00 m target' },
  womenPro: { sledPush: 152, sledPull: 103, farmers: 24, sandbag: 20, wallBall: 6, wallBallTarget: '2.70 m target' },
  menPro: { sledPush: 202, sledPull: 153, farmers: 32, sandbag: 30, wallBall: 9, wallBallTarget: '3.00 m target' },
} satisfies Record<string, Loads>

function buildStations(l: Loads, sledVerification: Verification, otherVerification: Verification): Record<StationId, StationStandard> {
  const s = (id: StationId, loadKg: number | null, loadLabel: string, verification: Verification, extra?: string): StationStandard => ({
    id,
    ...STATION_META[id],
    loadKg,
    loadLabel,
    verification,
    extra,
  })
  return {
    skierg: s('skierg', null, 'Damper preset 6 (adjustable)', 'rulebook'),
    sledPush: s('sledPush', l.sledPush, `${l.sledPush} kg incl. sled`, sledVerification, '4 x 12.5 m'),
    sledPull: s('sledPull', l.sledPull, `${l.sledPull} kg incl. sled`, sledVerification, '4 x 12.5 m'),
    burpeeBroadJump: s('burpeeBroadJump', null, 'Bodyweight', 'rulebook'),
    row: s('row', null, 'Damper preset 6', otherVerification),
    farmersCarry: s('farmersCarry', l.farmers, `2 x ${l.farmers} kg`, otherVerification),
    sandbagLunges: s('sandbagLunges', l.sandbag, `${l.sandbag} kg sandbag`, otherVerification),
    wallBalls: s('wallBalls', l.wallBall, `${l.wallBall} kg, ${l.wallBallTarget}`, otherVerification),
  }
}

const RUN_NOTE = '8 x 1 km runs, same for every division (Singles Rulebook §1, §8.1).'
const DOUBLES_NOTE =
  'Doubles: both partners run every 1 km together; station work is split freely, one works while the other rests ("You Go / I Go", Doubles Rulebook §8.2).'

export const DIVISIONS: Record<DivisionId, DivisionStandard> = {
  menOpen: { id: 'menOpen', name: "Men's Open", format: 'singles', runDistanceM: 1000, stations: buildStations(LOADS.men, 'rulebook', 'secondary'), notes: [RUN_NOTE] },
  womenOpen: { id: 'womenOpen', name: "Women's Open", format: 'singles', runDistanceM: 1000, stations: buildStations(LOADS.women, 'rulebook', 'secondary'), notes: [RUN_NOTE] },
  menPro: { id: 'menPro', name: "Men's Pro", format: 'singles', runDistanceM: 1000, stations: buildStations(LOADS.menPro, 'rulebook', 'secondary'), notes: [RUN_NOTE] },
  womenPro: { id: 'womenPro', name: "Women's Pro", format: 'singles', runDistanceM: 1000, stations: buildStations(LOADS.womenPro, 'rulebook', 'secondary'), notes: [RUN_NOTE] },
  doublesMen: { id: 'doublesMen', name: 'Doubles Men', format: 'doubles', runDistanceM: 1000, stations: buildStations(LOADS.men, 'rulebook', 'secondary'), notes: [RUN_NOTE, DOUBLES_NOTE] },
  doublesWomen: { id: 'doublesWomen', name: 'Doubles Women', format: 'doubles', runDistanceM: 1000, stations: buildStations(LOADS.women, 'rulebook', 'secondary'), notes: [RUN_NOTE, DOUBLES_NOTE] },
  doublesMixed: {
    id: 'doublesMixed',
    name: 'Doubles Mixed',
    format: 'doubles',
    runDistanceM: 1000,
    stations: buildStations(LOADS.men, 'unverified', 'unverified'),
    notes: [
      RUN_NOTE,
      DOUBLES_NOTE,
      "Mixed loads were not stated in the rulebook text that could be read. Men's Open loads are used as an editable placeholder: check the current Doubles Rulebook.",
    ],
  },
  doublesMenPro: { id: 'doublesMenPro', name: 'Doubles Men Pro', format: 'doubles', runDistanceM: 1000, stations: buildStations(LOADS.menPro, 'rulebook', 'secondary'), notes: [RUN_NOTE, DOUBLES_NOTE] },
  doublesWomenPro: { id: 'doublesWomenPro', name: 'Doubles Women Pro', format: 'doubles', runDistanceM: 1000, stations: buildStations(LOADS.womenPro, 'rulebook', 'secondary'), notes: [RUN_NOTE, DOUBLES_NOTE] },
}

export const DIVISION_IDS = Object.keys(DIVISIONS) as DivisionId[]

/** Race order: Run 1, Station 1, Run 2, Station 2, ... Run 8, Station 8. */
export type SegmentKey = { kind: 'run'; index: number } | { kind: 'station'; index: number; id: StationId }

export const RACE_ORDER: SegmentKey[] = STATION_IDS.flatMap((id, i) => [
  { kind: 'run', index: i } as SegmentKey,
  { kind: 'station', index: i, id } as SegmentKey,
])

export const RUN_COUNT = 8

export function cloneDivision(id: DivisionId): DivisionStandard {
  return structuredClone(DIVISIONS[id])
}

export const RULEBOOK_SOURCES = [
  { label: 'HYROX 25/26 Singles Rulebook R1', url: 'https://hyroxdach.com/wp-content/uploads/2025/06/25_26-Singles-Rulebook_en_R1.pdf' },
  { label: 'HYROX 25/26 Doubles Rulebook R1', url: 'https://hyrox.co.in/wp-content/uploads/2025/06/25-26-Doubles-Rulebook_en_R1.pdf' },
  { label: 'Official rulebook page', url: 'https://hyrox.com/rulebook/' },
]
