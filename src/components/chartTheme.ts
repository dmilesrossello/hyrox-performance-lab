/** Chart colours, validated for CVD separation and 3:1 contrast on the dark surface (#15171a). */
export const C = {
  run: '#338ced',
  station: '#e76624',
  roxzone: '#00a888',
  grid: '#2a2e35',
  axis: '#8b919a',
  text: '#e8eaed',
  accent: '#c8ff2e',
  muted: '#5c636e',
  // sequential blue steps for fatigue state dims (legs / grip / systemic) are categorical here
  legs: '#338ced',
  grip: '#e76624',
  systemic: '#00a888',
}

/** Fixed categorical order for scenarios / series (never cycled beyond 8). */
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']

export const tooltipStyle = {
  contentStyle: { background: '#1d2026', border: '1px solid #343a43', borderRadius: 8, color: C.text, fontSize: 12 },
  labelStyle: { color: C.text, fontWeight: 600 },
  itemStyle: { color: C.text },
  cursor: { fill: 'rgba(255,255,255,0.04)' },
}

export const axisProps = {
  stroke: C.grid,
  tick: { fill: C.axis, fontSize: 11 },
  tickLine: false,
}
