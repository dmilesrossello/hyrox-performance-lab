import { useEffect, useId, useState, type ReactNode } from 'react'
import { formatDuration, parseDuration } from '../engine/time'

/** Text input for m:ss / h:mm:ss durations. Commits on blur or Enter; invalid input is flagged and not committed. */
export function TimeInput({
  value,
  onChange,
  allowEmpty = false,
  placeholder,
  label,
  className = '',
  decimals = false,
  min = 0,
}: {
  value: number | null
  onChange: (sec: number | null) => void
  allowEmpty?: boolean
  placeholder?: string
  label?: string
  className?: string
  decimals?: boolean
  min?: number
}) {
  const fmt = (v: number | null) => (v == null ? '' : formatDuration(v, { decimals: decimals && v % 1 !== 0 }))
  const [text, setText] = useState(fmt(value))
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    setText(fmt(value))
    setInvalid(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const commit = () => {
    if (text.trim() === '') {
      if (allowEmpty) {
        setInvalid(false)
        onChange(null)
      } else {
        setText(fmt(value))
      }
      return
    }
    const sec = parseDuration(text)
    if (sec == null || sec < min) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    if (sec !== value) onChange(sec)
  }
  return (
    <input
      className={`input time ${invalid ? 'invalid' : ''} ${className}`}
      value={text}
      inputMode="decimal"
      aria-label={label}
      aria-invalid={invalid}
      title={invalid ? 'Use m:ss or h:mm:ss' : undefined}
      placeholder={placeholder ?? (allowEmpty ? 'auto' : 'm:ss')}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setText(fmt(value))
          setInvalid(false)
        }
      }}
    />
  )
}

/** Numeric input with clamping. */
export function NumInput({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  label,
  allowEmpty = false,
  className = '',
  suffix,
}: {
  value: number | null
  onChange: (v: number | null) => void
  min?: number
  max?: number
  step?: number
  label?: string
  allowEmpty?: boolean
  className?: string
  suffix?: string
}) {
  const [text, setText] = useState(value == null ? '' : String(value))
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    setText(value == null ? '' : String(round(value)))
    setInvalid(false)
  }, [value])
  const commit = () => {
    if (text.trim() === '') {
      if (allowEmpty) onChange(null)
      else setText(value == null ? '' : String(round(value)))
      return
    }
    const n = Number(text)
    if (!Number.isFinite(n) || n < min || n > max) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    if (n !== value) onChange(n)
  }
  return (
    <span className="num-wrap">
      <input
        className={`input num ${invalid ? 'invalid' : ''} ${className}`}
        type="number"
        value={text}
        step={step}
        min={Number.isFinite(min) ? min : undefined}
        max={Number.isFinite(max) ? max : undefined}
        aria-label={label}
        aria-invalid={invalid}
        title={invalid ? `Enter a number between ${min} and ${max}` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </span>
  )
}

function round(v: number) {
  return Math.round(v * 100) / 100
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format: (v: number) => string
  hint?: string
}) {
  const id = useId()
  const pct = ((value - min) / (max - min)) * 100
  const zero = min < 0 && max > 0 ? ((0 - min) / (max - min)) * 100 : null
  return (
    <div className="slider">
      <div className="slider-head">
        <label htmlFor={id}>{label}</label>
        <span className={`slider-val ${value !== 0 && zero != null ? (value < 0 ? 'good' : 'bad') : ''}`}>{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => zero != null && onChange(0)}
        style={{ '--pct': `${pct}%` } as React.CSSProperties}
      />
      {hint && <div className="slider-hint">{hint}</div>}
    </div>
  )
}

export function Card({ title, subtitle, actions, children, className = '' }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="muted small">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'accent' | 'good' | 'bad' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'official' | 'third' | 'sci' | 'est' | 'warn' | 'good' }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function Delta({ sec, invert = false }: { sec: number; invert?: boolean }) {
  const r = Math.round(sec)
  const good = invert ? r > 0 : r < 0
  if (r === 0) return <span className="delta">±0:00</span>
  return <span className={`delta ${good ? 'good' : 'bad'}`}>{(r > 0 ? '+' : '-') + formatDuration(Math.abs(r))}</span>
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Info({ children }: { children: ReactNode }) {
  return <div className="info">{children}</div>
}
