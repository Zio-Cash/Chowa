import type { AppState, CheckMetric, MetricGroup, MetricUnit, Program } from '../types'
import { addDays, dateKey, parseKey } from './date'
import { buildDaySummary, periodStats } from './history'

export interface Checkpoint {
  date: string
  label: string
  /** 0 = baseline */
  n: number
  /** settimana del percorso (0 = baseline) */
  week: number
}

/** Date dei check: baseline, poi ogni N settimane fino alla fine del percorso. */
export function checkpoints(p: Program): Checkpoint[] {
  const start = parseKey(p.inizio)
  const step = Math.max(1, p.ogni) * 7
  const total = Math.max(1, p.settimane) * 7
  const out: Checkpoint[] = []
  for (let d = 0, n = 0; d <= total; d += step, n++) {
    out.push({
      date: dateKey(addDays(start, d)),
      label: n === 0 ? 'Baseline' : `Checkpoint ${String(n).padStart(2, '0')}`,
      n,
      week: d / 7,
    })
  }
  // l'ultimo è sempre la valutazione finale (anche se non cade a passo pieno)
  const endKey = dateKey(addDays(start, total))
  if (out[out.length - 1].date !== endKey)
    out.push({ date: endKey, label: '', n: out.length, week: total / 7 })
  if (out.length > 1) out[out.length - 1].label = 'Final checkpoint'
  return out
}

/** Peso più vicino alla data (±3 giorni, a parità preferisce il giorno prima). */
export function weightNear(s: AppState, date: string): number | undefined {
  const d0 = parseKey(date)
  for (const off of [0, -1, 1, -2, 2, -3, 3]) {
    const w = s.weightLog[dateKey(addDays(d0, off))]
    if (w != null) return w
  }
  return undefined
}

export interface CheckSnapshot {
  weight?: number
  /** medie del periodo dal check precedente (escluso) a questo (incluso) */
  mediaKcal: number
  mediaDeficit: number
  allenamenti: number
  mediaPassi: number
  giorniPasti: number
  giorni: number
}

export function snapshot(s: AppState, from: string | null, to: string, today: string): CheckSnapshot {
  const days = []
  if (from) {
    const end = to < today ? to : today
    for (let d = addDays(parseKey(from), 1); dateKey(d) <= end; d = addDays(d, 1)) {
      days.push(buildDaySummary(s, dateKey(d)))
    }
  }
  const st = periodStats(days)
  return {
    weight: weightNear(s, to),
    mediaKcal: st.mediaKcal,
    mediaDeficit: st.mediaDeficit,
    allenamenti: st.allenamenti,
    mediaPassi: st.mediaPassi,
    giorniPasti: days.filter((d) => d.dietKcal > 0).length,
    giorni: days.length,
  }
}

/** Giorni tra due date (b − a). */
export const daysBetweenKeys = (a: string, b: string) =>
  Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86_400_000)

export const METRIC_GROUPS: { key: MetricGroup; label: string }[] = [
  { key: 'circ', label: 'Body composition' },
  { key: 'forza', label: 'Strength' },
  { key: 'resistenza', label: 'Cardio' },
]

export const METRIC_UNITS: MetricUnit[] = [
  'cm',
  'kg',
  '%',
  'reps',
  's',
  'min',
  'bpm',
  'km',
  'km/h',
  'kcal',
  'spm',
  '/10',
  'm',
]
export const unitLabel = (u: MetricUnit) => (u === 'spm' ? 'steps/min' : u)

const m = (id: string, nome: string, gruppo: MetricGroup, unita: MetricUnit): CheckMetric => ({
  id,
  nome,
  gruppo,
  unita,
})

/** Metriche di partenza (protocollo 12 settimane): si possono rinominare, togliere o aggiungere. */
export const DEFAULT_METRICS: CheckMetric[] = [
  m('waist', 'Waist', 'circ', 'cm'),
  m('abdomen', 'Abdomen', 'circ', 'cm'),
  m('glutes', 'Glutes', 'circ', 'cm'),
  m('arm_l', 'Arm L', 'circ', 'cm'),
  m('arm_r', 'Arm R', 'circ', 'cm'),
  m('thigh_up_l', 'Upper thigh L', 'circ', 'cm'),
  m('thigh_up_r', 'Upper thigh R', 'circ', 'cm'),
  m('thigh_mid_l', 'Mid thigh L', 'circ', 'cm'),
  m('thigh_mid_r', 'Mid thigh R', 'circ', 'cm'),
  m('calf_l', 'Calf L', 'circ', 'cm'),
  m('calf_r', 'Calf R', 'circ', 'cm'),
  m('bodyfat', 'Body fat (estimated)', 'circ', '%'),
  m('latpull', 'Cable Lat Pulldown · 40 kg', 'forza', 'reps'),
  m('row', 'Seated Cable Row · 40 kg', 'forza', 'reps'),
  m('legpress', 'Leg Press 45° · 70 kg', 'forza', 'reps'),
  m('legcurl', 'Seated Leg Curl · load tbd', 'forza', 'reps'),
  m('rotpress', 'Cable Rotational Press · load tbd', 'forza', 'reps'),
  m('c_dur', 'Duration', 'resistenza', 'min'),
  m('c_incl', 'Incline', 'resistenza', '%'),
  m('c_speed', 'Speed', 'resistenza', 'km/h'),
  m('c_hr_avg', 'Avg heart rate', 'resistenza', 'bpm'),
  m('c_hr_max', 'Max heart rate', 'resistenza', 'bpm'),
  m('c_hr_last5', 'Avg HR last 5 min', 'resistenza', 'bpm'),
  m('c_rpe', 'Perceived effort (RPE)', 'resistenza', '/10'),
  m('c_dist', 'Distance', 'resistenza', 'km'),
  m('c_kcal', 'Active calories', 'resistenza', 'kcal'),
  m('c_cad', 'Avg cadence', 'resistenza', 'spm'),
  m('c_stride', 'Stride length', 'resistenza', 'cm'),
]

export const metricsOf = (p: Program) => p.metriche ?? DEFAULT_METRICS

/** Valori registrati per un check (vuoto se non ancora rilevato). */
export const checkValues = (s: AppState, date: string) => s.settings.checkLog?.[date] ?? {}

/** Ultimo valore di una metrica in un check precedente a `date` (salta i check senza quel valore). */
export function previousValue(s: AppState, checks: Checkpoint[], date: string, id: string) {
  for (let i = checks.length - 1; i >= 0; i--) {
    const c = checks[i]
    if (c.date >= date) continue
    const v = s.settings.checkLog?.[c.date]?.[id]
    if (v != null) return v
  }
  return undefined
}
