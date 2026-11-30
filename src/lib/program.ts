import type { AppState, Program } from '../types'
import { addDays, dateKey, parseKey } from './date'
import { buildDaySummary, periodStats } from './history'

export interface Checkpoint {
  date: string
  label: string
  /** 0 = baseline */
  n: number
}

/** Date dei check: baseline, poi ogni N settimane fino alla fine del percorso. */
export function checkpoints(p: Program): Checkpoint[] {
  const start = parseKey(p.inizio)
  const step = Math.max(1, p.ogni) * 7
  const total = Math.max(1, p.settimane) * 7
  const out: Checkpoint[] = []
  for (let d = 0, n = 0; d <= total; d += step, n++) {
    out.push({ date: dateKey(addDays(start, d)), label: n === 0 ? 'Baseline' : `Check ${n}`, n })
  }
  // l'ultimo è sempre la valutazione finale (anche se non cade a passo pieno)
  const endKey = dateKey(addDays(start, total))
  if (out[out.length - 1].date !== endKey) out.push({ date: endKey, label: '', n: out.length })
  out[out.length - 1].label = `${p.settimane}-week review`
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
