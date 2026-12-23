import { useEffect, useState } from 'react'
import {
  createDefaultWorkPreferences,
  getWorkPreferencesStorageKey,
  loadWorkPreferences,
  minutesToTimeInput,
  saveWorkPreferences,
  timeInputToMinutes,
  WEEKDAY_LABELS,
  type WorkPreferences,
} from '@/utils/workPreferences'
import { Button, Card, Checkbox, IconButton } from './ui'
import { scheduleWorkspaceCategorySync } from '@/lib/workspaceSyncScheduler'

interface WorkPreferencesSectionProps {
  userId: string | null | undefined
  onSaved?: (msg: string) => void
}

export default function WorkPreferencesSection({ userId, onSaved }: WorkPreferencesSectionProps) {
  const storageKey = getWorkPreferencesStorageKey(userId)
  const [prefs, setPrefs] = useState<WorkPreferences>(() =>
    loadWorkPreferences(typeof localStorage !== 'undefined' ? localStorage : null, storageKey)
  )
  const [newBreakLabel, setNewBreakLabel] = useState('')
  const [newBreakStart, setNewBreakStart] = useState('15:00')
  const [newBreakEnd, setNewBreakEnd] = useState('15:15')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    setPrefs(loadWorkPreferences(typeof localStorage !== 'undefined' ? localStorage : null, storageKey))
  }, [storageKey])

  const commit = (next: WorkPreferences) => {
    setPrefs(next)
    saveWorkPreferences(typeof localStorage !== 'undefined' ? localStorage : null, storageKey, next)
    scheduleWorkspaceCategorySync(userId, 'work_preferences', next)
    setErrorMsg(null)
  }

  const updateDay = (dayIndex: number, patch: Partial<WorkPreferences['days'][number]>) => {
    const current = prefs.days[dayIndex]
    const nextDay = { ...current, ...patch }
    if (nextDay.endMinutes <= nextDay.startMinutes) {
      setErrorMsg('End time must be after start time.')
      return
    }
    commit({ ...prefs, days: { ...prefs.days, [dayIndex]: nextDay } })
  }

  const handleAddBreak = (e: React.FormEvent) => {
    e.preventDefault()
    const start = timeInputToMinutes(newBreakStart)
    const end = timeInputToMinutes(newBreakEnd)
    if (start === null || end === null || end <= start) {
      setErrorMsg('Break end time must be after start time.')
      return
    }
    const next: WorkPreferences = {
      ...prefs,
      breaks: [
        ...prefs.breaks,
        {
          id: `brk-${Date.now().toString(36)}`,
          label: newBreakLabel.trim() || 'Break',
          startMinutes: start,
          endMinutes: end,
        },
      ].sort((a, b) => a.startMinutes - b.startMinutes),
    }
    commit(next)
    setNewBreakLabel('')
    onSaved?.('Break added to work preferences.')
  }

  const handleReset = () => {
    const defaults = createDefaultWorkPreferences()
    commit(defaults)
    onSaved?.('Work preferences reset to defaults.')
  }

  return (
    <Card className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-landing-text-primary">
            Work Preferences &amp; Scheduling
          </h2>
          <p className="text-xs text-landing-text-secondary mt-0.5">
            Adaptive scheduling uses these working days, hours, and breaks locally for your account.
          </p>
        </div>
        <Button size="xs" variant="secondary" onClick={handleReset}>
          Reset defaults
        </Button>
      </div>

      {errorMsg && (
        <div role="alert" className="text-xs rounded-landing-control border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 px-3 py-2">
          {errorMsg}
        </div>
      )}

      {/* Working Days & Hours */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-landing-text-tertiary">
          Working Days &amp; Hours
        </h3>
        <div className="divide-y divide-landing-border-subtle border border-landing-border-subtle rounded-landing-control">
          {WEEKDAY_LABELS.map(({ dayIndex, full }) => {
            const sched = prefs.days[dayIndex]
            return (
              <div key={dayIndex} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                <label className="flex items-center gap-2 min-w-[110px] font-medium text-landing-text-primary">
                  <Checkbox
                    size="sm"
                    checked={sched.enabled}
                    onCheckedChange={(checked) => updateDay(dayIndex, { enabled: checked })}
                    aria-label={`Enable ${full}`}
                  />
                  <span>{full}</span>
                </label>
                {sched.enabled ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      aria-label={`${full} start time`}
                      value={minutesToTimeInput(sched.startMinutes)}
                      onChange={(e) => {
                        const mins = timeInputToMinutes(e.target.value)
                        if (mins !== null) updateDay(dayIndex, { startMinutes: mins })
                      }}
                      className="px-2 py-1 text-xs rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                    <span className="text-landing-text-tertiary">to</span>
                    <input
                      type="time"
                      aria-label={`${full} end time`}
                      value={minutesToTimeInput(sched.endMinutes)}
                      onChange={(e) => {
                        const mins = timeInputToMinutes(e.target.value)
                        if (mins !== null) updateDay(dayIndex, { endMinutes: mins })
                      }}
                      className="px-2 py-1 text-xs rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
                    />
                  </div>
                ) : (
                  <span className="text-landing-text-tertiary">Off</span>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Recurring Breaks */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-landing-text-tertiary">
          Recurring Breaks
        </h3>
        {prefs.breaks.length > 0 && (
          <ul className="divide-y divide-landing-border-subtle border border-landing-border-subtle rounded-landing-control">
            {prefs.breaks.map((brk) => (
              <li key={brk.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                <span className="font-medium text-landing-text-primary truncate">{brk.label}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-landing-mono tabular-nums text-landing-text-secondary">
                    {minutesToTimeInput(brk.startMinutes)} – {minutesToTimeInput(brk.endMinutes)}
                  </span>
                  <IconButton
                    size="sm"
                    aria-label={`Remove break ${brk.label}`}
                    onClick={() =>
                      commit({ ...prefs, breaks: prefs.breaks.filter((b) => b.id !== brk.id) })
                    }
                  >
                    <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={handleAddBreak} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newBreakLabel}
            onChange={(e) => setNewBreakLabel(e.target.value)}
            placeholder="Break label (e.g. Tea)"
            aria-label="New break label"
            className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
          />
          <input
            type="time"
            value={newBreakStart}
            onChange={(e) => setNewBreakStart(e.target.value)}
            aria-label="Break start time"
            className="px-2 py-1.5 text-xs rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
          />
          <input
            type="time"
            value={newBreakEnd}
            onChange={(e) => setNewBreakEnd(e.target.value)}
            aria-label="Break end time"
            className="px-2 py-1.5 text-xs rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
          />
          <Button type="submit" size="xs" variant="secondary">
            Add break
          </Button>
        </form>
      </div>

      {/* Scheduling Defaults */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <label htmlFor="pref-default-duration" className="block text-landing-text-secondary mb-1">
            Default duration (m)
          </label>
          <input
            id="pref-default-duration"
            type="number"
            min="10"
            max="240"
            value={prefs.defaultDurationMinutes}
            onChange={(e) =>
              commit({ ...prefs, defaultDurationMinutes: Math.max(10, Math.min(240, Number(e.target.value) || 30)) })
            }
            className="w-full px-2.5 py-1.5 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
          />
        </div>
        <div>
          <label htmlFor="pref-min-block" className="block text-landing-text-secondary mb-1">
            Min block (m)
          </label>
          <input
            id="pref-min-block"
            type="number"
            min="5"
            max="120"
            value={prefs.minBlockMinutes}
            onChange={(e) =>
              commit({ ...prefs, minBlockMinutes: Math.max(5, Math.min(120, Number(e.target.value) || 15)) })
            }
            className="w-full px-2.5 py-1.5 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
          />
        </div>
        <div>
          <label htmlFor="pref-buffer" className="block text-landing-text-secondary mb-1">
            Gap buffer (m)
          </label>
          <input
            id="pref-buffer"
            type="number"
            min="0"
            max="60"
            value={prefs.bufferMinutes}
            onChange={(e) =>
              commit({ ...prefs, bufferMinutes: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })
            }
            className="w-full px-2.5 py-1.5 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
          />
        </div>
        <div>
          <label htmlFor="pref-max-workload" className="block text-landing-text-secondary mb-1">
            Max daily (m)
          </label>
          <input
            id="pref-max-workload"
            type="number"
            min="30"
            max="1440"
            value={prefs.maxDailyWorkloadMinutes ?? ''}
            placeholder="No limit"
            onChange={(e) => {
              const raw = e.target.value.trim()
              commit({
                ...prefs,
                maxDailyWorkloadMinutes: raw === '' ? null : Math.max(30, Math.min(1440, Number(raw) || 360)),
              })
            }}
            className="w-full px-2.5 py-1.5 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-landing-text-primary"
          />
        </div>
      </div>
    </Card>
  )
}
