import { useCallback, useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/store'
import { dateKey, MESI_BREVI, parseKey } from '../lib/date'
import { fmtSteps } from '../lib/goals'
import { currentCycle } from '../lib/cycle'
import {
  checkpoints,
  checkValues,
  daysBetweenKeys,
  METRIC_GROUPS,
  METRIC_UNITS,
  metricsOf,
  previousValue,
  snapshot,
  unitLabel,
  weightNear,
  type Checkpoint,
} from '../lib/program'
import {
  deleteCheckPhoto,
  listCheckPhotos,
  POSES,
  resizeImage,
  saveCheckPhoto,
  type CheckPhoto,
  type PhotoPose,
} from '../store/photos'
import { uid } from '../store/seed'
import type { AppState, CheckMetric, MetricGroup, MetricUnit, Program } from '../types'
import { Icon } from './brand'
import { Button, Card, CardTitle, Field, NumberInput, Segmented, Sheet, Stepper } from './ui'

const short = (k: string) => {
  const d = parseKey(k)
  return `${d.getDate()} ${MESI_BREVI[d.getMonth()]}`
}
const signed = (n: number, dec = 0) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(dec)}`
/** differenza leggibile: niente decimali se i valori sono interi */
const diff = (a: number, b: number) => {
  const d = Math.round((a - b) * 100) / 100
  return d === 0 ? '=' : signed(d, Number.isInteger(a) && Number.isInteger(b) ? 0 : 1)
}

/** Fase del ciclo in un giorno, se il ciclo è tracciato. */
function cycleAt(s: AppState, date: string) {
  const c = currentCycle(s.cycle, date)
  return c ? `Cycle day ${c.day} · ${c.phase.nome}` : null
}

/** Foto dei checkpoint (IndexedDB locale), ricaricate dopo ogni modifica. */
function useCheckPhotos() {
  const [photos, setPhotos] = useState<CheckPhoto[]>([])
  const reload = useCallback(() => {
    listCheckPhotos()
      .then(setPhotos)
      .catch(() => setPhotos([]))
  }, [])
  useEffect(reload, [reload])
  const get = (date: string, pose: PhotoPose) => photos.find((p) => p.date === date && p.pose === pose)
  return { photos, reload, get }
}

/** Percorso a checkpoint: baseline, un check ogni N settimane, checkpoint finale. */
export default function ProgramCard() {
  const { state, setProgram, setCheckValues, setWeight } = useStore()
  const p = state.settings.programma
  const [editing, setEditing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [openCheck, setOpenCheck] = useState<string | null>(null)
  const [logging, setLogging] = useState<Checkpoint | null>(null)
  const [compare, setCompare] = useState<{ date: string; pose: PhotoPose } | null>(null)
  const pics = useCheckPhotos()
  const today = dateKey()

  const checks = useMemo(() => (p ? checkpoints(p) : []), [p])
  const snaps = useMemo(
    () => checks.map((c, i) => snapshot(state, i ? checks[i - 1].date : null, c.date, today)),
    [checks, state, today],
  )

  const importSheet = importing && (
    <ImportSheet
      current={p}
      onClose={() => setImporting(false)}
      onImport={(imp) => {
        setProgram({ ...imp.program, metriche: imp.program.metriche ?? p?.metriche })
        for (const [date, vals] of Object.entries(imp.valori)) {
          setCheckValues(date, { ...checkValues(state, date), ...vals })
        }
        for (const [date, kg] of Object.entries(imp.peso)) setWeight(date, kg)
        setImporting(false)
      }}
    />
  )

  if (!p) {
    return (
      <>
        <Card>
          <CardTitle>Program</CardTitle>
          <p className="-mt-1 mb-3 text-sm leading-relaxed text-muted">
            Set a program with regular checkpoints (e.g. 12 weeks, one every 2 weeks): measurements, photos,
            strength and cardio tests, compared with day one and with the previous checkpoint.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="soft" onClick={() => setEditing(true)}>
              Start a program
            </Button>
            <Button variant="ghost" onClick={() => setImporting(true)}>
              Import protocol
            </Button>
          </div>
        </Card>
        {editing && <ProgramSheet onClose={() => setEditing(false)} onSave={setProgram} />}
        {importSheet}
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
  const metrics = metricsOf(p)
  const baseVals = checkValues(state, checks[0].date)

  let headline: string
  if (!started) {
    const d = daysBetweenKeys(today, p.inizio)
    headline = `Starts ${short(p.inizio)} · in ${d} ${d === 1 ? 'day' : 'days'}`
  } else if (finished) headline = 'Program completed'
  else headline = `Week ${week} of ${p.settimane}`

  let nextTxt = ''
  if (next && !finished) {
    const d = daysBetweenKeys(today, next.date)
    nextTxt =
      d === 0
        ? `${next.label} is today`
        : `${next.label} · ${short(next.date)} · in ${d} ${d === 1 ? 'day' : 'days'}`
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-base tracking-wide">{p.nome}</h2>
          <div className="mt-0.5 text-sm text-ink">{headline}</div>
        </div>
        <button
          onClick={() => setEditing(true)}
          className="shrink-0 text-xs text-teal transition active:opacity-60"
        >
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
          const vals = checkValues(state, c.date)
          const logged = metrics.filter((m) => vals[m.id] != null).length
          const nPics = POSES.filter((ps) => pics.get(c.date, ps.key)).length
          const canLog = done || isNext
          const cyc = canLog ? cycleAt(state, c.date) : null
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
                  <span
                    className={`w-px flex-1 ${checks[i + 1].date <= today ? 'bg-teal' : 'bg-black/10'}`}
                  />
                )}
              </div>
              <div className="mb-2 min-w-0 flex-1">
                <button
                  onClick={() => canLog && setOpenCheck(isOpen ? null : c.date)}
                  className="w-full rounded-2xl px-3 py-1.5 text-left transition active:bg-black/[0.03]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-sm ${done || isNext ? 'font-medium text-ink' : 'text-muted'}`}>
                      {c.label}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted tabular">
                      Week {c.week} · {c.date === today ? 'Today' : short(c.date)}
                    </span>
                  </div>
                  {(done || logged > 0) && (
                    <div className="mt-0.5 font-mono text-[11px] text-muted tabular">
                      {s.weight != null ? `${s.weight} kg` : 'no weight logged'}
                      {delta != null && ` · ${signed(delta, 1)} kg`}
                      {logged > 0 && ` · ${logged}/${metrics.length} metrics`}
                      {nPics > 0 && ` · ${nPics}/4 photos`}
                    </div>
                  )}
                  {cyc && <div className="mt-0.5 text-[11px] text-muted">{cyc}</div>}
                  {canLog && !isOpen && logged === 0 && (
                    <div className="mt-0.5 text-[11px] text-teal">Tap to log this checkpoint</div>
                  )}
                </button>
                {isOpen && (
                  <div className="space-y-3 px-3 pb-1 pt-1">
                    {nPics > 0 && (
                      <div className="grid grid-cols-4 gap-1.5">
                        {POSES.map((ps) => {
                          const ph = pics.get(c.date, ps.key)
                          return ph ? (
                            <button
                              key={ps.key}
                              onClick={() => setCompare({ date: c.date, pose: ps.key })}
                              aria-label={`Compare ${ps.label}`}
                              className="aspect-[3/4] overflow-hidden rounded-xl bg-black/[0.04]"
                            >
                              <img src={ph.dataUrl} alt={ps.label} className="h-full w-full object-cover" />
                            </button>
                          ) : (
                            <div key={ps.key} className="aspect-[3/4] rounded-xl bg-black/[0.04]" />
                          )
                        })}
                      </div>
                    )}
                    {i > 0 && done && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <Mini label="Avg kcal" value={s.mediaKcal > 0 ? `${s.mediaKcal}` : '—'} />
                        <Mini label="Avg balance" value={s.giorniPasti ? signed(s.mediaDeficit) : '—'} />
                        <Mini label="Workouts" value={`${s.allenamenti}`} />
                        <Mini label="Avg steps" value={s.mediaPassi ? fmtSteps(s.mediaPassi) : '—'} />
                        <div className="col-span-2 text-[11px] text-muted">
                          Since the previous checkpoint · meals logged on {s.giorniPasti}/{s.giorni} days
                        </div>
                      </div>
                    )}
                    {logged > 0 && (
                      <MetricSummary
                        metrics={metrics}
                        vals={vals}
                        baseVals={i > 0 ? baseVals : undefined}
                        prevOf={(id) => (i > 1 ? previousValue(state, checks, c.date, id) : undefined)}
                      />
                    )}
                    <Button variant="soft" className="min-h-[40px] w-full" onClick={() => setLogging(c)}>
                      {logged > 0 || nPics > 0 ? 'Edit checkpoint' : 'Log checkpoint'}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {logging && (
        <CheckSheet
          check={logging}
          metrics={metrics}
          initial={checkValues(state, logging.date)}
          baseVals={logging.n > 0 ? baseVals : undefined}
          prevOf={(id) => (logging.n > 1 ? previousValue(state, checks, logging.date, id) : undefined)}
          baseWeight={logging.n > 0 ? base : undefined}
          weight={state.weightLog[logging.date] ?? weightNear(state, logging.date)}
          cycle={cycleAt(state, logging.date)}
          photoOf={(pose) => pics.get(logging.date, pose)}
          onPhotosChanged={pics.reload}
          onClose={() => setLogging(null)}
          onSave={(vals, w, wChanged) => {
            setCheckValues(logging.date, vals)
            if (wChanged) setWeight(logging.date, w)
            setLogging(null)
          }}
        />
      )}
      {compare && (
        <CompareSheet
          checks={checks.filter((c) => c.date <= compare.date)}
          date={compare.date}
          pose={compare.pose}
          photoOf={pics.get}
          onClose={() => setCompare(null)}
        />
      )}
      {editing && (
        <ProgramSheet
          initial={p}
          onClose={() => setEditing(false)}
          onSave={setProgram}
          onImport={() => {
            setEditing(false)
            setImporting(true)
          }}
          onRemove={() => {
            if (confirm('Remove this program? Your logged data, checkpoint metrics and photos stay saved.')) {
              setProgram(undefined)
              setEditing(false)
            }
          }}
        />
      )}
      {importSheet}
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

/** Valori di un check raggruppati, con il confronto con il Day 01 e con il check precedente. */
function MetricSummary({
  metrics,
  vals,
  baseVals,
  prevOf,
}: {
  metrics: CheckMetric[]
  vals: Record<string, number>
  baseVals?: Record<string, number>
  prevOf: (id: string) => number | undefined
}) {
  const showCompare = !!baseVals
  return (
    <div className="space-y-2">
      {METRIC_GROUPS.map((g) => {
        const rows = metrics.filter((m) => m.gruppo === g.key && vals[m.id] != null)
        if (!rows.length) return null
        return (
          <div key={g.key}>
            <div className="mb-1 flex items-end justify-between gap-2 text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
              <span>{g.label}</span>
              {showCompare && (
                <span className="shrink-0 normal-case tracking-normal">vs day 1 · vs prev</span>
              )}
            </div>
            <div className="divide-y divide-black/[0.05] rounded-xl bg-black/[0.04] px-2.5">
              {rows.map((m) => {
                const v = vals[m.id]
                const b = baseVals?.[m.id]
                const pv = prevOf(m.id)
                return (
                  <div key={m.id} className="flex items-baseline justify-between gap-2 py-1.5 text-xs">
                    <span className="min-w-0 truncate text-ink">{m.nome}</span>
                    <span className="shrink-0 text-right font-mono tabular">
                      <span className="font-bold text-ink">
                        {v}
                        {m.unita === '/10' ? '' : ' '}
                        {unitLabel(m.unita)}
                      </span>
                      {showCompare && (
                        <span className="ml-1.5 text-muted">
                          {b != null ? diff(v, b) : '—'} · {pv != null ? diff(v, pv) : '—'}
                        </span>
                      )}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Riquadro foto di una posa: tocca per aggiungere o sostituire (fotocamera o libreria). */
function PhotoTile({
  label,
  photo,
  onPick,
  onRemove,
}: {
  label: string
  photo?: CheckPhoto
  onPick: (file: File) => void
  onRemove: () => void
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label className="relative block aspect-[3/4] cursor-pointer overflow-hidden rounded-xl bg-black/[0.05] ring-1 ring-black/[0.04] transition active:scale-[0.98]">
        {photo ? (
          <img src={photo.dataUrl} alt={label} className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-muted">
            <Icon.camera size={20} />
          </span>
        )}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={`${photo ? 'Replace' : 'Add'} ${label} photo`}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) onPick(f)
          }}
        />
      </label>
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[11px] text-muted">{label}</span>
        {photo && (
          <button
            onClick={onRemove}
            aria-label={`Remove ${label} photo`}
            className="text-muted active:opacity-60"
          >
            <Icon.close size={12} />
          </button>
        )}
      </div>
    </div>
  )
}

/** Scheda per inserire peso, foto e metriche di un checkpoint. */
function CheckSheet({
  check,
  metrics,
  initial,
  baseVals,
  prevOf,
  baseWeight,
  weight,
  cycle,
  photoOf,
  onPhotosChanged,
  onClose,
  onSave,
}: {
  check: Checkpoint
  metrics: CheckMetric[]
  initial: Record<string, number>
  baseVals?: Record<string, number>
  prevOf: (id: string) => number | undefined
  baseWeight?: number
  weight?: number
  cycle: string | null
  photoOf: (pose: PhotoPose) => CheckPhoto | undefined
  onPhotosChanged: () => void
  onClose: () => void
  onSave: (vals: Record<string, number>, weight: number, weightChanged: boolean) => void
}) {
  // si parte dai valori già salvati (anche di metriche non più in lista, per non perderli)
  const [vals, setVals] = useState<Record<string, number>>({ ...initial })
  const [w, setW] = useState<number>(weight ?? 0)
  const [busy, setBusy] = useState(false)

  async function pick(pose: PhotoPose, file: File) {
    setBusy(true)
    try {
      await saveCheckPhoto(check.date, pose, await resizeImage(file, 1080))
      onPhotosChanged()
    } catch {
      alert('Couldn’t save the photo.')
    }
    setBusy(false)
  }
  async function remove(pose: PhotoPose, label: string) {
    if (!confirm(`Remove the ${label.toLowerCase()} photo of this checkpoint?`)) return
    await deleteCheckPhoto(check.date, pose).catch(() => undefined)
    onPhotosChanged()
  }

  const hint = (id: string, u: MetricUnit) => {
    const b = baseVals?.[id]
    const pv = prevOf(id)
    const parts = [b != null && `Day 1: ${b}`, pv != null && `prev: ${pv}`].filter(Boolean)
    return parts.length ? `${parts.join(' · ')} ${unitLabel(u)}` : null
  }

  return (
    <Sheet open onClose={onClose} title={`${check.label} · ${short(check.date)}`}>
      <div className="space-y-5">
        {cycle && <div className="-mt-1 rounded-xl bg-black/[0.04] px-3 py-2 text-xs text-ink">{cycle}</div>}
        <Field label="Weight">
          <NumberInput value={w || ''} onChange={setW} suffix="kg" />
          {baseWeight != null && <span className="text-[11px] text-muted">Day 1: {baseWeight} kg</span>}
        </Field>

        <div>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">Photos</span>
            {busy && <span className="text-[11px] text-muted">Saving…</span>}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {POSES.map((ps) => (
              <PhotoTile
                key={ps.key}
                label={ps.label}
                photo={photoOf(ps.key)}
                onPick={(f) => pick(ps.key, f)}
                onRemove={() => remove(ps.key, ps.label)}
              />
            ))}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
            Same light, distance, clothes, posture and possibly the same time of day. Photos are saved right
            away and stay on this device.
          </p>
        </div>

        {METRIC_GROUPS.map((g) => {
          const list = metrics.filter((m) => m.gruppo === g.key)
          if (!list.length) return null
          return (
            <div key={g.key}>
              <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                {g.label}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {list.map((m) => {
                  const h = hint(m.id, m.unita)
                  return (
                    <div key={m.id} className="flex min-w-0 flex-col gap-1">
                      <span className="truncate text-xs text-ink">{m.nome}</span>
                      <NumberInput
                        value={vals[m.id] ?? ''}
                        onChange={(v) => setVals((cur) => ({ ...cur, [m.id]: v }))}
                        suffix={unitLabel(m.unita)}
                      />
                      {h && <span className="truncate text-[11px] text-muted">{h}</span>}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
        <p className="text-xs text-muted">
          Leave a field empty if you didn’t measure it. You can change the list of metrics from Edit.
        </p>
        <Button className="w-full" onClick={() => onSave(vals, w, w !== (weight ?? 0))}>
          Save
        </Button>
      </div>
    </Sheet>
  )
}

/** Confronto foto: stessa posa, Day 01 / check precedente / questo check. */
function CompareSheet({
  checks,
  date,
  pose: initialPose,
  photoOf,
  onClose,
}: {
  checks: Checkpoint[]
  date: string
  pose: PhotoPose
  photoOf: (date: string, pose: PhotoPose) => CheckPhoto | undefined
  onClose: () => void
}) {
  const [pose, setPose] = useState<PhotoPose>(initialPose)
  const cur = checks.find((c) => c.date === date)
  const baseline = checks[0]
  const prev = [...checks].reverse().find((c) => c.date < date && c.n > 0 && photoOf(c.date, pose))
  const cols = [baseline, prev, cur].filter((c, i, a): c is Checkpoint => !!c && a.indexOf(c) === i)
  return (
    <Sheet open onClose={onClose} title="Compare photos">
      <div className="space-y-3">
        <Segmented<PhotoPose>
          options={POSES.map((p) => ({ value: p.key, label: p.label.replace(' side', '') }))}
          value={pose}
          onChange={setPose}
        />
        <div className={`grid gap-2 ${cols.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {cols.map((c) => {
            const ph = photoOf(c.date, pose)
            return (
              <div key={c.date} className="flex min-w-0 flex-col gap-1">
                <div className="aspect-[3/4] overflow-hidden rounded-xl bg-black/[0.05]">
                  {ph ? (
                    <img src={ph.dataUrl} alt={`${c.label} ${pose}`} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center px-2 text-center text-[11px] text-muted">
                      No photo
                    </span>
                  )}
                </div>
                <span className="truncate text-[11px] text-ink">{c.n === 0 ? 'Day 1' : c.label}</span>
                <span className="font-mono text-[10px] text-muted">{short(c.date)}</span>
              </div>
            )
          })}
        </div>
      </div>
    </Sheet>
  )
}

const UNIT_FOR: Record<MetricGroup, MetricUnit> = { circ: 'cm', forza: 'reps', resistenza: 'min' }

function ProgramSheet({
  initial,
  onClose,
  onSave,
  onImport,
  onRemove,
}: {
  initial?: Program
  onClose: () => void
  onSave: (p: Program) => void
  onImport?: () => void
  onRemove?: () => void
}) {
  const [d, setD] = useState<Program>(
    initial ?? { nome: 'Body Recomposition', inizio: dateKey(), settimane: 12, ogni: 2 },
  )
  const [metrics, setMetrics] = useState<CheckMetric[]>(() => metricsOf(d).map((m) => ({ ...m })))
  const editMetric = (id: string, patch: Partial<CheckMetric>) =>
    setMetrics((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)))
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
        <Field label="Baseline (day 1)">
          <input
            type="date"
            value={d.inizio}
            onChange={(e) => e.target.value && setD({ ...d, inizio: e.target.value })}
            className="min-h-[46px] w-full rounded-2xl bg-surface2 px-4 outline-none ring-1 ring-black/[0.05] focus:ring-teal/30"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Weeks">
            <Stepper
              value={d.settimane}
              onChange={(settimane) => setD({ ...d, settimane })}
              min={1}
              max={52}
            />
          </Field>
          <Field label="Check every (weeks)">
            <Stepper value={d.ogni} onChange={(ogni) => setD({ ...d, ogni })} min={1} max={12} />
          </Field>
        </div>
        <p className="text-xs text-muted">
          Baseline + {n} {n === 1 ? 'checkpoint' : 'checkpoints'}, the final one at week {d.settimane}.
        </p>

        <div className="space-y-3 pt-1">
          <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
            Metrics at every checkpoint
          </div>
          {METRIC_GROUPS.map((g) => (
            <div key={g.key} className="rounded-2xl bg-black/[0.03] p-2.5">
              <div className="mb-1.5 px-1 text-xs font-medium text-ink">{g.label}</div>
              <div className="space-y-1.5">
                {metrics
                  .filter((m) => m.gruppo === g.key)
                  .map((m) => (
                    <div key={m.id} className="flex items-center gap-1.5">
                      <input
                        value={m.nome}
                        onChange={(e) => editMetric(m.id, { nome: e.target.value })}
                        placeholder="Name"
                        autoFocus={!m.nome}
                        aria-label="Metric name"
                        className="min-h-[40px] min-w-0 flex-1 rounded-xl bg-surface2 px-3 text-sm outline-none ring-1 ring-black/[0.05] focus:ring-teal/30"
                      />
                      <select
                        value={m.unita}
                        onChange={(e) => editMetric(m.id, { unita: e.target.value as MetricUnit })}
                        aria-label="Unit"
                        className="min-h-[40px] rounded-xl bg-surface2 px-2 text-sm outline-none ring-1 ring-black/[0.05]"
                      >
                        {METRIC_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {unitLabel(u)}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => setMetrics((list) => list.filter((x) => x.id !== m.id))}
                        aria-label={`Remove ${m.nome || 'metric'}`}
                        className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl text-muted transition active:bg-black/[0.05]"
                      >
                        <Icon.close size={16} />
                      </button>
                    </div>
                  ))}
              </div>
              <button
                onClick={() =>
                  setMetrics((list) => [
                    ...list,
                    { id: uid(), nome: '', gruppo: g.key, unita: UNIT_FOR[g.key] },
                  ])
                }
                className="mt-1.5 flex items-center gap-1 px-1 py-1 text-xs text-teal transition active:opacity-60"
              >
                <Icon.plus size={14} /> Add
              </button>
            </div>
          ))}
          <p className="text-[11px] text-muted">
            Strength: keep the same load, written in the name (e.g. “Leg Press 45° · 70 kg”), and log the
            reps. Cardio: repeat the same protocol (duration, incline, speed) every time. Removing a metric
            hides it, values already logged stay saved.
          </p>
        </div>

        <Button
          className="w-full"
          onClick={() => {
            const metriche = metrics.map((m) => ({ ...m, nome: m.nome.trim() })).filter((m) => m.nome)
            onSave({ ...d, nome: d.nome.trim() || 'Program', metriche })
            onClose()
          }}
        >
          Save
        </Button>
        {onImport && (
          <Button variant="ghost" className="w-full" onClick={onImport}>
            Import values
          </Button>
        )}
        {onRemove && (
          <Button variant="ghost" className="w-full" onClick={onRemove}>
            Remove program
          </Button>
        )}
      </div>
    </Sheet>
  )
}

interface ProtocolImport {
  program: Program
  valori: Record<string, Record<string, number>>
  peso: Record<string, number>
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Valida il JSON del protocollo: programma, metriche (facoltative), valori e pesi per data. */
function parseProtocol(text: string, current?: Program): ProtocolImport | string {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return 'This is not valid JSON.'
  }
  if (!raw || typeof raw !== 'object') return 'This is not valid JSON.'
  const r = raw as Record<string, unknown>
  const inizio = typeof r.inizio === 'string' ? r.inizio : current?.inizio
  if (!inizio || !DATE_RE.test(inizio)) return 'Missing "inizio" (start date, YYYY-MM-DD).'
  const int = (v: unknown, def: number) => (typeof v === 'number' && v >= 1 ? Math.round(v) : def)
  const program: Program = {
    nome: typeof r.nome === 'string' && r.nome.trim() ? r.nome.trim() : (current?.nome ?? 'Program'),
    inizio,
    settimane: int(r.settimane, current?.settimane ?? 12),
    ogni: int(r.ogni, current?.ogni ?? 2),
  }
  if (Array.isArray(r.metriche)) {
    const groups = METRIC_GROUPS.map((g) => g.key as string)
    const list: CheckMetric[] = []
    for (const m of r.metriche as Record<string, unknown>[]) {
      if (!m || typeof m.nome !== 'string' || !m.nome.trim()) continue
      list.push({
        id: typeof m.id === 'string' && m.id ? m.id : uid(),
        nome: m.nome.trim(),
        gruppo: (groups.includes(m.gruppo as string) ? m.gruppo : 'circ') as MetricGroup,
        unita: (METRIC_UNITS.includes(m.unita as MetricUnit) ? m.unita : 'cm') as MetricUnit,
      })
    }
    if (list.length) program.metriche = list
  }
  const valori: ProtocolImport['valori'] = {}
  if (r.valori && typeof r.valori === 'object') {
    for (const [date, vals] of Object.entries(r.valori as Record<string, unknown>)) {
      if (!DATE_RE.test(date) || !vals || typeof vals !== 'object') continue
      const clean: Record<string, number> = {}
      for (const [k, v] of Object.entries(vals as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) clean[k] = v
      }
      if (Object.keys(clean).length) valori[date] = clean
    }
  }
  const peso: Record<string, number> = {}
  if (r.peso && typeof r.peso === 'object') {
    for (const [date, kg] of Object.entries(r.peso as Record<string, unknown>)) {
      if (DATE_RE.test(date) && typeof kg === 'number' && kg > 20 && kg < 400) peso[date] = kg
    }
  }
  return { program, valori, peso }
}

function ImportSheet({
  current,
  onClose,
  onImport,
}: {
  current?: Program
  onClose: () => void
  onImport: (p: ProtocolImport) => void
}) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  return (
    <Sheet open onClose={onClose} title="Import protocol">
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-muted">
          Paste the program JSON: dates, metrics and the values of one or more checkpoints. Values already
          logged on other dates are kept.
        </p>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setErr('')
          }}
          rows={9}
          spellCheck={false}
          placeholder='{"nome": "…", "inizio": "2026-12-01", "valori": {…}}'
          className="w-full rounded-2xl bg-surface2 p-3 font-mono text-xs outline-none ring-1 ring-black/[0.05] focus:ring-teal/30"
        />
        {err && <p className="text-xs text-shu">{err}</p>}
        <Button
          className="w-full"
          disabled={!text.trim()}
          onClick={() => {
            const res = parseProtocol(text, current)
            if (typeof res === 'string') setErr(res)
            else onImport(res)
          }}
        >
          Import
        </Button>
      </div>
    </Sheet>
  )
}
