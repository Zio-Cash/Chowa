import { useMemo, useState } from 'react'
import { useStore } from '../store/store'
import { dateKey, MESI_BREVI, parseKey } from '../lib/date'
import { fmtSteps } from '../lib/goals'
import { checkpoints, daysBetweenKeys, snapshot } from '../lib/program'
import type { Program } from '../types'
import { Button, Card, CardTitle, Field, Sheet, Stepper } from './ui'

const short = (k: string) => {
  const d = parseKey(k)
  return `${d.getDate()} ${MESI_BREVI[d.getMonth()]}`
}
const signed = (n: number, dec = 0) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(dec)}`

/** Percorso a check periodici: baseline, check ogni N settimane, valutazione finale. */
export default function ProgramCard() {
  const { state, setProgram } = useStore()
  const p = state.settings.programma
  const [editing, setEditing] = useState(false)
  const [openCheck, setOpenCheck] = useState<string | null>(null)
  const today = dateKey()

  const checks = useMemo(() => (p ? checkpoints(p) : []), [p])
  const snaps = useMemo(
    () => checks.map((c, i) => snapshot(state, i ? checks[i - 1].date : null, c.date, today)),
    [checks, state, today],
  )

  if (!p) {
    return (
      <>
        <Card>
          <CardTitle>Program</CardTitle>
          <p className="-mt-1 mb-3 text-sm leading-relaxed text-muted">
            Set a program with regular check-ins (e.g. 12 weeks, one check every 2 weeks) and follow your
            progress from the baseline.
          </p>
          <Button variant="soft" className="w-full" onClick={() => setEditing(true)}>
            Start a program
          </Button>
        </Card>
        {editing && <ProgramSheet onClose={() => setEditing(false)} onSave={setProgram} />}
      </>
    )
  }

  const end = checks[checks.length - 1].date
  const elapsed = Math.max(0, daysBetweenKeys(p.inizio, today))
  const totalDays = daysBetweenKeys(p.inizio, end)
  const started = today >= p.inizio
  const finished = today > end
  const week = Math.min(p.settimane, Math.floor(elapsed / 7) + 1)
  const next = checks.find((c) => c.date >= today)
  const base = snaps[0]?.weight

  let headline: string
  if (!started) {
    const d = daysBetweenKeys(today, p.inizio)
    headline = `Starts ${short(p.inizio)} · in ${d} ${d === 1 ? 'day' : 'days'}`
  } else if (finished) headline = 'Program completed'
  else headline = `Week ${week} of ${p.settimane}`

  let nextTxt = ''
  if (next && !finished) {
    const d = daysBetweenKeys(today, next.date)
    nextTxt = d === 0 ? `${next.label} is today` : `${next.label} · ${short(next.date)} · in ${d} ${d === 1 ? 'day' : 'days'}`
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-base tracking-wide">{p.nome}</h2>
          <div className="mt-0.5 text-sm text-ink">{headline}</div>
        </div>
        <button onClick={() => setEditing(true)} className="shrink-0 text-xs text-teal transition active:opacity-60">
          Edit
        </button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/[0.06]">
        <div
          className="h-full w-full origin-left rounded-full bg-teal transition-transform duration-500"
          style={{ transform: `scaleX(${totalDays ? Math.min(1, elapsed / totalDays) : 0})` }}
        />
      </div>
      {nextTxt && <div className="mt-2 text-xs text-muted">Next: {nextTxt}</div>}

      <div className="mt-4">
        {checks.map((c, i) => {
          const s = snaps[i]
          const done = c.date <= today
          const isNext = next?.date === c.date && !finished
          const isOpen = openCheck === c.date
          const delta = base != null && s.weight != null && i > 0 ? s.weight - base : null
          return (
            <div key={c.date} className="relative flex gap-3 pb-1">
              {/* linea del percorso */}
              <div className="flex w-3 flex-col items-center">
                <span
                  className={`mt-[7px] h-3 w-3 shrink-0 rounded-full ${
                    done ? 'bg-teal' : isNext ? 'bg-surface2 ring-2 ring-teal' : 'bg-black/10'
                  }`}
                />
                {i < checks.length - 1 && (
                  <span className={`w-px flex-1 ${checks[i + 1].date <= today ? 'bg-teal' : 'bg-black/10'}`} />
                )}
              </div>
              <button
                onClick={() => done && i > 0 && setOpenCheck(isOpen ? null : c.date)}
                className="mb-2 min-w-0 flex-1 rounded-2xl px-3 py-1.5 text-left transition active:bg-black/[0.03]"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`text-sm ${done || isNext ? 'font-medium text-ink' : 'text-muted'}`}>{c.label}</span>
                  <span className="shrink-0 font-mono text-xs text-muted tabular">
                    {c.date === today ? 'Today' : short(c.date)}
                  </span>
                </div>
                {done && (
                  <div className="mt-0.5 font-mono text-[11px] text-muted tabular">
                    {s.weight != null ? `${s.weight} kg` : 'no weight logged'}
                    {delta != null && ` · ${signed(delta, 1)} kg`}
                    {i > 0 && s.mediaKcal > 0 && ` · avg ${s.mediaKcal} kcal`}
                  </div>
                )}
                {isOpen && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <Mini label="Avg kcal" value={s.mediaKcal > 0 ? `${s.mediaKcal}` : '—'} />
                    <Mini label="Avg balance" value={s.giorniPasti ? signed(s.mediaDeficit) : '—'} />
                    <Mini label="Workouts" value={`${s.allenamenti}`} />
                    <Mini label="Avg steps" value={s.mediaPassi ? fmtSteps(s.mediaPassi) : '—'} />
                    <div className="col-span-2 text-[11px] text-muted">
                      Since the previous check · meals logged on {s.giorniPasti}/{s.giorni} days
                    </div>
                  </div>
                )}
              </button>
            </div>
          )
        })}
      </div>
      {editing && (
        <ProgramSheet
          initial={p}
          onClose={() => setEditing(false)}
          onSave={setProgram}
          onRemove={() => {
            if (confirm('Remove this program? Your logged data stays as it is.')) {
              setProgram(undefined)
              setEditing(false)
            }
          }}
        />
      )}
    </Card>
  )
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-black/[0.04] px-2.5 py-1.5">
      <div className="font-mono text-sm font-bold tabular text-ink">{value}</div>
      <div className="text-[10px] text-muted">{label}</div>
    </div>
  )
}

function ProgramSheet({
  initial,
  onClose,
  onSave,
  onRemove,
}: {
  initial?: Program
  onClose: () => void
  onSave: (p: Program) => void
  onRemove?: () => void
}) {
  const [d, setD] = useState<Program>(
    initial ?? { nome: 'Body Recomposition', inizio: dateKey(), settimane: 12, ogni: 2 },
  )
  const n = Math.floor(d.settimane / Math.max(1, d.ogni))
  return (
    <Sheet open onClose={onClose} title={initial ? 'Edit program' : 'New program'}>
      <div className="space-y-3">
        <Field label="Name">
          <input
            value={d.nome}
            onChange={(e) => setD({ ...d, nome: e.target.value })}
            className="min-h-[46px] w-full rounded-2xl bg-surface2 px-4 outline-none ring-1 ring-black/[0.05] focus:ring-teal/30"
          />
        </Field>
        <Field label="Baseline (start date)">
          <input
            type="date"
            value={d.inizio}
            onChange={(e) => e.target.value && setD({ ...d, inizio: e.target.value })}
            className="min-h-[46px] w-full rounded-2xl bg-surface2 px-4 outline-none ring-1 ring-black/[0.05] focus:ring-teal/30"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Weeks">
            <Stepper value={d.settimane} onChange={(settimane) => setD({ ...d, settimane })} min={1} max={52} />
          </Field>
          <Field label="Check every (weeks)">
            <Stepper value={d.ogni} onChange={(ogni) => setD({ ...d, ogni })} min={1} max={12} />
          </Field>
        </div>
        <p className="text-xs text-muted">
          Baseline + {n} {n === 1 ? 'check' : 'checks'}, the last one is the {d.settimane}-week review.
        </p>
        <Button
          className="w-full"
          onClick={() => {
            onSave({ ...d, nome: d.nome.trim() || 'Program' })
            onClose()
          }}
        >
          Save
        </Button>
        {onRemove && (
          <Button variant="ghost" className="w-full" onClick={onRemove}>
            Remove program
          </Button>
        )}
      </div>
    </Sheet>
  )
}
