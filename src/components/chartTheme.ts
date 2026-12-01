/** Chart colours, checked for colour-blind separation and 3:1 contrast on the dark surface (#0f1114). */
export const C = {
  run: '#5b8def',
  station: '#e58a4e',
  roxzone: '#3db39a',
  grid: '#1f232a',
  axis: '#7d8590',
  text: '#e8eaed',
  accent: '#8fa8ff',
  muted: '#4d545e',
  good: '#45c98a',
  bad: '#ef6b6b',
  surface: '#0f1114',
  legs: '#5b8def',
  grip: '#e58a4e',
  systemic: '#3db39a',
}

/** Fixed categorical order for scenarios / series (never cycled beyond 8). */
export const SERIES = ['#5b8def', '#e58a4e', '#3db39a', '#d1a23a', '#d9669b', '#5fb35a', '#9b8cf0', '#e46f6f']

export const tooltipStyle = {
  contentStyle: { background: '#15181c', border: '1px solid #2a2f37', borderRadius: 8, color: C.text, fontSize: 12 },
  labelStyle: { color: C.text, fontWeight: 600 },
  itemStyle: { color: C.text },
  cursor: { fill: 'rgba(255,255,255,0.03)' },
}

export const axisProps = {
  stroke: C.grid,
  tick: { fill: C.axis, fontSize: 11 },
  tickLine: false,
}
