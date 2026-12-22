import { useMemo, useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import {
  computeHabitStats,
  DEFAULT_ROUTINE_TEMPLATES,
  formatHabitFrequency,
  generateHabitEntityId,
  getHabitStatusForDate,
  getRoutineEstimatedMinutes,
  HABIT_CATEGORIES,
  instantiateRoutineTemplate,
  isHabitScheduledOnDate,
  isRoutineScheduledOnDate,
  recordHabitCompletion,
  removeHabitCompletion,
  WEEKDAY_SHORT_LABELS,
  type Habit,
  type HabitCategory,
  type HabitFrequency,
  type HabitsRoutinesState,
  type Routine,
  type RoutineSession,
  type RoutineStep,
} from '@/utils/habitsAndRoutines'
import { Button, Card, Checkbox } from './ui'

interface RoutinesViewProps {
  state: HabitsRoutinesState
  todayStr: string
  onChangeState: (next: HabitsRoutinesState) => void
  onStartFocusStep: (stepTitle: string, durationMinutes: number | null) => void
}

type RoutinesTab = 'today' | 'habits' | 'routines' | 'history'

export default function RoutinesView({
  state,
  todayStr,
  onChangeState,
  onStartFocusStep,
}: RoutinesViewProps) {
  const [tab, setTab] = useState<RoutinesTab>('today')

  // Habit modal state
  const [habitFormOpen, setHabitFormOpen] = useState(false)
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null)
  const [habitName, setHabitName] = useState('')
  const [habitDesc, setHabitDesc] = useState('')
  const [habitCategory, setHabitCategory] = useState<HabitCategory>('Personal')
  const [freqType, setFreqType] = useState<HabitFrequency['type']>('daily')
  const [freqDays, setFreqDays] = useState<number[]>([1, 2, 3, 4, 5])
  const [freqTarget, setFreqTarget] = useState(3)
  const [habitTime, setHabitTime] = useState('')
  const [habitDuration, setHabitDuration] = useState('')
  const [habitReminder, setHabitReminder] = useState(false)

  // Routine modal state
  const [routineFormOpen, setRoutineFormOpen] = useState(false)
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null)
  const [routineName, setRoutineName] = useState('')
  const [routineDesc, setRoutineDesc] = useState('')
  const [routineCategory, setRoutineCategory] = useState<HabitCategory>('Productivity')
  const [routineTime, setRoutineTime] = useState('')
  const [routineWeekdays, setRoutineWeekdays] = useState<number[]>([1, 2, 3, 4, 5])
  const [routineSteps, setRoutineSteps] = useState<RoutineStep[]>([])
  const [newStepTitle, setNewStepTitle] = useState('')
  const [newStepDuration, setNewStepDuration] = useState('15')
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false)

  // Active routine session
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const inProgress = state.sessions.find((s) => s.status === 'in_progress')
    return inProgress ? inProgress.id : null
  })

  const todayHabits = useMemo(
    () => state.habits.filter((h) => isHabitScheduledOnDate(h, todayStr)),
    [state.habits, todayStr]
  )
  const todayCompletedCount = useMemo(
    () =>
      todayHabits.filter((h) =>
        state.records.some((r) => r.habitId === h.id && r.date === todayStr && r.status === 'completed')
      ).length,
    [todayHabits, state.records, todayStr]
  )
  const todayRoutines = useMemo(
    () => state.routines.filter((rt) => isRoutineScheduledOnDate(rt, todayStr)),
    [state.routines, todayStr]
  )

  const activeHabits = useMemo(() => state.habits.filter((h) => h.status === 'active'), [state.habits])
  const pausedHabits = useMemo(() => state.habits.filter((h) => h.status === 'paused'), [state.habits])
  const archivedHabits = useMemo(() => state.habits.filter((h) => h.status === 'archived'), [state.habits])

  const activeSession = useMemo(
    () => state.sessions.find((s) => s.id === activeSessionId) ?? null,
    [state.sessions, activeSessionId]
  )
  const activeSessionRoutine = useMemo(
    () => (activeSession ? state.routines.find((r) => r.id === activeSession.routineId) ?? null : null),
    [activeSession, state.routines]
  )

  const last7Days = useMemo(() => {
    const today = parseISO(`${todayStr}T00:00:00`)
    const list: string[] = []
    for (let i = 6; i >= 0; i--) {
      list.push(format(addDays(today, -i), 'yyyy-MM-dd'))
    }
    return list
  }, [todayStr])

  const openNewHabitForm = () => {
    setEditingHabitId(null)
    setHabitName('')
    setHabitDesc('')
    setHabitCategory('Personal')
    setFreqType('daily')
    setFreqDays([1, 2, 3, 4, 5])
    setFreqTarget(3)
    setHabitTime('')
    setHabitDuration('')
    setHabitReminder(false)
    setHabitFormOpen(true)
  }

  const openEditHabitForm = (h: Habit) => {
    setEditingHabitId(h.id)
    setHabitName(h.name)
    setHabitDesc(h.description ?? '')
    setHabitCategory(h.category)
    setFreqType(h.frequency.type)
    setFreqDays(h.frequency.type === 'weekdays' ? h.frequency.days : [1, 2, 3, 4, 5])
    setFreqTarget(h.frequency.type === 'weekly_target' ? h.frequency.targetPerWeek : 3)
    setHabitTime(h.preferredTime ?? '')
    setHabitDuration(h.estimatedDurationMinutes ? String(h.estimatedDurationMinutes) : '')
    setHabitReminder(h.reminderEnabled)
    setHabitFormOpen(true)
  }

  const saveHabit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = habitName.trim()
    if (!trimmed) return
    const nowIso = new Date().toISOString()
    const frequency: HabitFrequency =
      freqType === 'weekdays'
        ? { type: 'weekdays', days: freqDays.length > 0 ? freqDays : [1, 2, 3, 4, 5] }
        : freqType === 'weekly_target'
          ? { type: 'weekly_target', targetPerWeek: freqTarget }
          : { type: 'daily' }
    const parsedDur = parseInt(habitDuration, 10)
    const estimatedDurationMinutes =
      Number.isFinite(parsedDur) && parsedDur > 0 && parsedDur <= 480 ? parsedDur : null

    if (editingHabitId) {
      onChangeState({
        ...state,
        habits: state.habits.map((h) =>
          h.id === editingHabitId
            ? {
                ...h,
                name: trimmed,
                description: habitDesc.trim() || null,
                category: habitCategory,
                frequency,
                preferredTime: habitTime || null,
                estimatedDurationMinutes,
                reminderEnabled: habitReminder,
                updatedAt: nowIso,
              }
            : h
        ),
      })
    } else {
      const next: Habit = {
        id: generateHabitEntityId('hab'),
        name: trimmed,
        description: habitDesc.trim() || null,
        category: habitCategory,
        frequency,
        preferredTime: habitTime || null,
        estimatedDurationMinutes,
        status: 'active',
        reminderEnabled: habitReminder,
        createdAt: `${todayStr}T00:00:00.000Z`,
        updatedAt: nowIso,
      }
      onChangeState({ ...state, habits: [...state.habits, next] })
    }
    setHabitFormOpen(false)
  }

  const updateHabitStatus = (habitId: string, status: Habit['status']) => {
    onChangeState({
      ...state,
      habits: state.habits.map((h) =>
        h.id === habitId ? { ...h, status, updatedAt: new Date().toISOString() } : h
      ),
    })
  }

  const deleteHabit = (habitId: string) => {
    onChangeState({
      ...state,
      habits: state.habits.filter((h) => h.id !== habitId),
      records: state.records.filter((r) => r.habitId !== habitId),
    })
  }

  const openNewRoutineForm = () => {
    setEditingRoutineId(null)
    setRoutineName('')
    setRoutineDesc('')
    setRoutineCategory('Productivity')
    setRoutineTime('08:00')
    setRoutineWeekdays([1, 2, 3, 4, 5])
    setRoutineSteps([])
    setNewStepTitle('')
    setNewStepDuration('15')
    setRoutineFormOpen(true)
  }

  const openEditRoutineForm = (rt: Routine) => {
    setEditingRoutineId(rt.id)
    setRoutineName(rt.name)
    setRoutineDesc(rt.description ?? '')
    setRoutineCategory(rt.category)
    setRoutineTime(rt.preferredTime ?? '')
    setRoutineWeekdays(rt.weekdays)
    setRoutineSteps(rt.steps.map((s) => ({ ...s })))
    setNewStepTitle('')
    setNewStepDuration('15')
    setRoutineFormOpen(true)
  }

  const addRoutineStep = () => {
    const t = newStepTitle.trim()
    if (!t) return
    const dur = parseInt(newStepDuration, 10)
    const step: RoutineStep = {
      id: generateHabitEntityId('rstp'),
      title: t,
      durationMinutes: Number.isFinite(dur) && dur > 0 && dur <= 480 ? dur : null,
      habitId: null,
      orderIndex: routineSteps.length,
    }
    setRoutineSteps([...routineSteps, step])
    setNewStepTitle('')
  }

  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= routineSteps.length) return
    const next = [...routineSteps]
    const [item] = next.splice(idx, 1)
    next.splice(target, 0, item)
    setRoutineSteps(next.map((s, i) => ({ ...s, orderIndex: i })))
  }

  const saveRoutine = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = routineName.trim()
    if (!trimmed) return
    const nowIso = new Date().toISOString()
    const orderedSteps = routineSteps.map((s, i) => ({ ...s, orderIndex: i }))
    if (editingRoutineId) {
      onChangeState({
        ...state,
        routines: state.routines.map((rt) =>
          rt.id === editingRoutineId
            ? {
                ...rt,
                name: trimmed,
                description: routineDesc.trim() || null,
                category: routineCategory,
                preferredTime: routineTime || null,
                weekdays: routineWeekdays,
                steps: orderedSteps,
                updatedAt: nowIso,
              }
            : rt
        ),
      })
    } else {
      const next: Routine = {
        id: generateHabitEntityId('rtn'),
        name: trimmed,
        description: routineDesc.trim() || null,
        category: routineCategory,
        preferredTime: routineTime || null,
        weekdays: routineWeekdays,
        steps: orderedSteps,
        enabled: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      }
      onChangeState({ ...state, routines: [...state.routines, next] })
    }
    setRoutineFormOpen(false)
  }

  const startOrResumeRoutine = (routine: Routine) => {
    const existing = state.sessions.find(
      (s) => s.routineId === routine.id && s.status === 'in_progress'
    )
    if (existing) {
      setActiveSessionId(existing.id)
      return
    }
    const newSession: RoutineSession = {
      id: generateHabitEntityId('rses'),
      routineId: routine.id,
      date: todayStr,
      status: 'in_progress',
      completedStepIds: [],
      startedAt: new Date().toISOString(),
      completedAt: null,
    }
    onChangeState({ ...state, sessions: [newSession, ...state.sessions] })
    setActiveSessionId(newSession.id)
  }

  const toggleSessionStep = (sessionId: string, stepId: string) => {
    onChangeState({
      ...state,
      sessions: state.sessions.map((s) => {
        if (s.id !== sessionId) return s
        const exists = s.completedStepIds.includes(stepId)
        return {
          ...s,
          completedStepIds: exists
            ? s.completedStepIds.filter((id) => id !== stepId)
            : [...s.completedStepIds, stepId],
        }
      }),
    })
  }

  const finishRoutineSession = (sessionId: string) => {
    onChangeState({
      ...state,
      sessions: state.sessions.map((s) =>
        s.id === sessionId
          ? { ...s, status: 'completed', completedAt: new Date().toISOString() }
          : s
      ),
    })
    setActiveSessionId(null)
  }

  const renderHabitCard = (habit: Habit) => {
    const stats = computeHabitStats(habit, state.records, todayStr, 28)
    return (
      <Card key={habit.id} padding="md" className="space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold text-landing-text-primary">{habit.name}</h4>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-landing-inset border border-landing-border-subtle text-landing-text-secondary">
                {habit.category}
              </span>
              {habit.status !== 'active' && (
                <span className="text-[11px] px-2 py-0.5 rounded-full border border-landing-border-strong text-landing-text-secondary capitalize">
                  {habit.status}
                </span>
              )}
            </div>
            {habit.description && (
              <p className="text-xs text-landing-text-secondary mt-0.5">{habit.description}</p>
            )}
            <p className="text-[11px] font-landing-mono tabular-nums text-landing-text-tertiary mt-1">
              {formatHabitFrequency(habit.frequency)}
              {habit.preferredTime ? ` · ${habit.preferredTime}` : ''}
              {habit.estimatedDurationMinutes ? ` · ~${habit.estimatedDurationMinutes}m` : ''}
              {stats.consistencyRate !== null ? ` · ${stats.consistencyRate}% (28d)` : ''}
              {stats.currentStreak > 0 ? ` · ${stats.currentStreak}d streak` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="xs" onClick={() => openEditHabitForm(habit)}>
              Edit
            </Button>
            {habit.status === 'active' ? (
              <Button variant="outline" size="xs" onClick={() => updateHabitStatus(habit.id, 'paused')}>
                Pause
              </Button>
            ) : (
              <Button variant="outline" size="xs" onClick={() => updateHabitStatus(habit.id, 'active')}>
                Resume
              </Button>
            )}
            {habit.status !== 'archived' && (
              <Button variant="outline" size="xs" onClick={() => updateHabitStatus(habit.id, 'archived')}>
                Archive
              </Button>
            )}
            <Button variant="ghost" size="xs" onClick={() => deleteHabit(habit.id)}>
              Delete
            </Button>
          </div>
        </div>
      </Card>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-landing-text-primary">
              Routines &amp; Habits
            </h1>
            <p className="text-xs text-landing-text-secondary mt-0.5">
              Track daily consistency and run reusable routines without cluttering your task list.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={openNewRoutineForm}>
              New Routine
            </Button>
            <Button variant="primary" size="sm" onClick={openNewHabitForm}>
              New Habit
            </Button>
          </div>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Routines sections" className="flex flex-wrap gap-1 border-b border-landing-border-subtle pb-2">
          {(['today', 'habits', 'routines', 'history'] as RoutinesTab[]).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-landing-control text-xs font-medium capitalize transition-colors ${
                tab === id
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-landing-text-secondary hover:bg-landing-inset hover:text-landing-text-primary'
              }`}
            >
              {id === 'today' ? "Today's Habits" : id === 'habits' ? 'My Habits' : id === 'routines' ? 'My Routines' : 'History'}
            </button>
          ))}
        </div>

        {/* Active Routine Session Banner */}
        {activeSession && activeSessionRoutine && (
          <Card padding="md" className="space-y-3 border-landing-border-strong">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-landing-mono uppercase tracking-wider text-landing-text-tertiary">
                  Active Routine Session
                </div>
                <h2 className="text-sm font-semibold text-landing-text-primary">
                  {activeSessionRoutine.name}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="xs" onClick={() => setActiveSessionId(null)}>
                  Pause
                </Button>
                <Button variant="primary" size="xs" onClick={() => finishRoutineSession(activeSession.id)}>
                  Finish Routine
                </Button>
              </div>
            </div>
            <ul className="space-y-1.5">
              {activeSessionRoutine.steps.map((step) => {
                const done = activeSession.completedStepIds.includes(step.id)
                return (
                  <li
                    key={step.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        size="sm"
                        checked={done}
                        onCheckedChange={() => toggleSessionStep(activeSession.id, step.id)}
                        aria-label={`Mark step "${step.title}" complete`}
                      />
                      <span className={`truncate ${done ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary font-medium'}`}>
                        {step.title}
                      </span>
                      {step.durationMinutes && (
                        <span className="shrink-0 text-[10px] font-landing-mono tabular-nums text-landing-text-tertiary">
                          ~{step.durationMinutes}m
                        </span>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => onStartFocusStep(step.title, step.durationMinutes)}
                    >
                      Focus
                    </Button>
                  </li>
                )
              })}
            </ul>
          </Card>
        )}

        {/* TODAY TAB */}
        {tab === 'today' && (
          <div className="space-y-5">
            <Card padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-landing-text-primary">
                  Today&apos;s Habits
                </h2>
                <span className="text-xs font-landing-mono tabular-nums text-landing-text-secondary">
                  {todayCompletedCount}/{todayHabits.length} completed
                </span>
              </div>
              {todayHabits.length === 0 ? (
                <p className="text-xs text-landing-text-secondary py-4 text-center">
                  No habits scheduled for today. Create your first habit to start tracking consistency.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {todayHabits.map((h) => {
                    const status = getHabitStatusForDate(state.records, h.id, todayStr, todayStr, true)
                    const isDone = status === 'completed'
                    const isSkipped = status === 'skipped'
                    return (
                      <li
                        key={h.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Checkbox
                            size="sm"
                            checked={isDone}
                            onCheckedChange={(checked) =>
                              onChangeState(
                                checked
                                  ? recordHabitCompletion(state, h.id, todayStr, 'completed')
                                  : removeHabitCompletion(state, h.id, todayStr)
                              )
                            }
                            aria-label={`Mark "${h.name}" completed`}
                          />
                          <div className="min-w-0">
                            <span className={`block truncate font-medium ${isDone ? 'line-through text-landing-text-tertiary' : 'text-landing-text-primary'}`}>
                              {h.name}
                            </span>
                            <span className="text-[11px] font-landing-mono tabular-nums text-landing-text-tertiary">
                              {h.category}
                              {h.preferredTime ? ` · ${h.preferredTime}` : ''}
                              {h.estimatedDurationMinutes ? ` · ~${h.estimatedDurationMinutes}m` : ''}
                              {isSkipped ? ' · Skipped' : ''}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isSkipped ? (
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => onChangeState(removeHabitCompletion(state, h.id, todayStr))}
                            >
                              Undo Skip
                            </Button>
                          ) : (
                            !isDone && (
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => onChangeState(recordHabitCompletion(state, h.id, todayStr, 'skipped'))}
                              >
                                Skip
                              </Button>
                            )
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>

            <Card padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-landing-text-primary">
                  Today&apos;s Routines ({todayRoutines.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('routines')}
                  className="text-xs text-landing-text-secondary hover:text-landing-text-primary hover:underline"
                >
                  Manage routines
                </button>
              </div>
              {todayRoutines.length === 0 ? (
                <p className="text-xs text-landing-text-secondary py-3 text-center">
                  No routines scheduled today. Create one or start from a template.
                </p>
              ) : (
                <ul className="space-y-2">
                  {todayRoutines.map((rt) => {
                    const hasPaused = state.sessions.some((s) => s.routineId === rt.id && s.status === 'in_progress')
                    const estMin = getRoutineEstimatedMinutes(rt)
                    return (
                      <li
                        key={rt.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-landing-control bg-landing-inset border border-landing-border-subtle text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-landing-text-primary block">{rt.name}</span>
                          <span className="font-landing-mono tabular-nums text-[11px] text-landing-text-tertiary">
                            {rt.steps.length} steps
                            {estMin > 0 ? ` · ~${estMin}m` : ''}
                            {rt.preferredTime ? ` · ${rt.preferredTime}` : ''}
                          </span>
                        </div>
                        <Button variant="secondary" size="xs" onClick={() => startOrResumeRoutine(rt)}>
                          {hasPaused ? 'Resume' : 'Start'}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>
        )}

        {/* HABITS TAB */}
        {tab === 'habits' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                Active ({activeHabits.length})
              </h2>
              {activeHabits.length === 0 ? (
                <Card variant="inset" padding="md" className="text-xs text-landing-text-secondary text-center">
                  No active habits yet. Click &ldquo;New Habit&rdquo; to create one.
                </Card>
              ) : (
                activeHabits.map(renderHabitCard)
              )}
            </div>
            {pausedHabits.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                  Paused ({pausedHabits.length})
                </h2>
                {pausedHabits.map(renderHabitCard)}
              </div>
            )}
            {archivedHabits.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                  Archived ({archivedHabits.length})
                </h2>
                {archivedHabits.map(renderHabitCard)}
              </div>
            )}
          </div>
        )}

        {/* ROUTINES TAB */}
        {tab === 'routines' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                Saved Routines ({state.routines.length})
              </h2>
              <Button variant="outline" size="xs" onClick={() => setTemplateMenuOpen((o) => !o)}>
                From Template
              </Button>
            </div>

            {templateMenuOpen && (
              <Card variant="inset" padding="md" className="space-y-2">
                <div className="text-xs font-semibold text-landing-text-primary">Starter Routine Templates</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DEFAULT_ROUTINE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const created = instantiateRoutineTemplate(tpl)
                        onChangeState({ ...state, routines: [...state.routines, created] })
                        setTemplateMenuOpen(false)
                      }}
                      className="text-left p-3 rounded-landing-control bg-white dark:bg-zinc-900 border border-landing-border-subtle hover:border-landing-border-strong transition-colors"
                    >
                      <div className="text-xs font-semibold text-landing-text-primary">{tpl.name}</div>
                      <div className="text-[11px] text-landing-text-secondary mt-0.5">{tpl.description}</div>
                      <div className="text-[10px] font-landing-mono text-landing-text-tertiary mt-1">
                        {tpl.steps.length} steps · {tpl.preferredTime}
                      </div>
                    </button>
                  ))}
                </div>
              </Card>
            )}

            {state.routines.length === 0 ? (
              <Card variant="inset" padding="md" className="text-xs text-landing-text-secondary text-center">
                No routines yet. Create a custom routine or add one from a template.
              </Card>
            ) : (
              <div className="space-y-3">
                {state.routines.map((rt) => {
                  const estMin = getRoutineEstimatedMinutes(rt)
                  const completedRuns = state.sessions.filter((s) => s.routineId === rt.id && s.status === 'completed').length
                  return (
                    <Card key={rt.id} padding="md" className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-landing-text-primary">{rt.name}</h3>
                          {rt.description && (
                            <p className="text-xs text-landing-text-secondary mt-0.5">{rt.description}</p>
                          )}
                          <p className="text-[11px] font-landing-mono tabular-nums text-landing-text-tertiary mt-1">
                            {rt.steps.length} steps
                            {estMin > 0 ? ` · ~${estMin}m` : ''}
                            {rt.preferredTime ? ` · ${rt.preferredTime}` : ''}
                            {completedRuns > 0 ? ` · ${completedRuns} completed` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button variant="primary" size="xs" onClick={() => startOrResumeRoutine(rt)}>
                            Start
                          </Button>
                          <Button variant="outline" size="xs" onClick={() => openEditRoutineForm(rt)}>
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              onChangeState({
                                ...state,
                                routines: state.routines.filter((item) => item.id !== rt.id),
                                sessions: state.sessions.filter((s) => s.routineId !== rt.id),
                              })
                            }
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    </Card>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* HISTORY TAB */}
        {tab === 'history' && (
          <div className="space-y-4">
            <Card padding="md" className="space-y-3 overflow-x-auto">
              <h2 className="text-sm font-semibold text-landing-text-primary">7-Day Habit History</h2>
              {state.habits.length === 0 ? (
                <p className="text-xs text-landing-text-secondary">No habits to display yet.</p>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-landing-text-tertiary font-landing-mono">
                      <th className="text-left py-1.5 pr-3 font-medium">Habit</th>
                      {last7Days.map((d) => (
                        <th key={d} className="text-center px-1.5 py-1.5 font-medium tabular-nums">
                          {d.slice(8)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {state.habits.map((h) => (
                      <tr key={h.id} className="border-t border-landing-border-subtle">
                        <td className="py-2 pr-3 font-medium text-landing-text-primary whitespace-nowrap">
                          {h.name}
                        </td>
                        {last7Days.map((d) => {
                          const scheduled = isHabitScheduledOnDate(h, d)
                          const st = getHabitStatusForDate(state.records, h.id, d, todayStr, scheduled)
                          const mark = st === 'completed' ? '●' : st === 'skipped' ? '–' : st === 'missed' ? '○' : '·'
                          return (
                            <td
                              key={d}
                              title={`${d}: ${st}`}
                              className="text-center px-1.5 py-2 font-landing-mono text-landing-text-secondary"
                            >
                              {mark}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="text-[11px] font-landing-mono text-landing-text-tertiary">
                ● Completed · – Skipped · ○ Missed · · Unscheduled / Pending
              </p>
            </Card>

            <Card padding="md" className="space-y-2">
              <h2 className="text-sm font-semibold text-landing-text-primary">Recent Routine Sessions</h2>
              {state.sessions.length === 0 ? (
                <p className="text-xs text-landing-text-secondary">No routine sessions logged yet.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {state.sessions.slice(0, 10).map((s) => {
                    const rt = state.routines.find((r) => r.id === s.routineId)
                    return (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-landing-control bg-landing-inset border border-landing-border-subtle"
                      >
                        <span className="font-medium text-landing-text-primary truncate">
                          {rt?.name ?? 'Routine'}
                        </span>
                        <span className="font-landing-mono tabular-nums text-[11px] text-landing-text-tertiary shrink-0">
                          {s.date} · {s.completedStepIds.length}/{rt?.steps.length ?? s.completedStepIds.length} steps · {s.status === 'completed' ? 'Completed' : 'In progress'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          </div>
        )}

        {/* HABIT FORM MODAL */}
        {habitFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={editingHabitId ? 'Edit habit' : 'Create habit'}>
            <Card padding="lg" className="w-full max-w-md space-y-4 max-h-[90vh] overflow-y-auto">
              <h2 className="text-base font-semibold text-landing-text-primary">
                {editingHabitId ? 'Edit Habit' : 'New Habit'}
              </h2>
              <form onSubmit={saveHabit} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">Name</label>
                  <input
                    type="text"
                    required
                    value={habitName}
                    onChange={(e) => setHabitName(e.target.value)}
                    placeholder="e.g. Read 20 minutes"
                    className="w-full px-3 py-2 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Description (optional)</label>
                  <input
                    type="text"
                    value={habitDesc}
                    onChange={(e) => setHabitDesc(e.target.value)}
                    placeholder="Optional note or cue"
                    className="w-full px-3 py-2 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium mb-1">Category</label>
                    <select
                      value={habitCategory}
                      onChange={(e) => setHabitCategory(e.target.value as HabitCategory)}
                      className="w-full px-2.5 py-2 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    >
                      {HABIT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Frequency</label>
                    <select
                      value={freqType}
                      onChange={(e) => setFreqType(e.target.value as HabitFrequency['type'])}
                      className="w-full px-2.5 py-2 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    >
                      <option value="daily">Every day</option>
                      <option value="weekdays">Selected weekdays</option>
                      <option value="weekly_target">Times per week</option>
                    </select>
                  </div>
                </div>
                {freqType === 'weekdays' && (
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_SHORT_LABELS.map((label, idx) => {
                      const active = freqDays.includes(idx)
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() =>
                            setFreqDays((prev) =>
                              prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort()
                            )
                          }
                          className={`px-2 py-1 rounded border text-[11px] font-medium ${
                            active
                              ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                              : 'border-landing-border-subtle text-landing-text-secondary'
                          }`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                )}
                {freqType === 'weekly_target' && (
                  <div>
                    <label className="block font-medium mb-1">Target times per week (1–7)</label>
                    <input
                      type="number"
                      min={1}
                      max={7}
                      value={freqTarget}
                      onChange={(e) => setFreqTarget(Math.min(7, Math.max(1, Number(e.target.value) || 1)))}
                      className="w-24 px-2.5 py-1.5 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium mb-1">Preferred time</label>
                    <input
                      type="time"
                      value={habitTime}
                      onChange={(e) => setHabitTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Duration (min)</label>
                    <input
                      type="number"
                      min={1}
                      max={480}
                      value={habitDuration}
                      onChange={(e) => setHabitDuration(e.target.value)}
                      placeholder="e.g. 20"
                      className="w-full px-2.5 py-1.5 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-landing-text-secondary">
                  <input
                    type="checkbox"
                    checked={habitReminder}
                    onChange={(e) => setHabitReminder(e.target.checked)}
                  />
                  <span>Enable in-app reminder preference</span>
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setHabitFormOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    {editingHabitId ? 'Save Changes' : 'Create Habit'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}

        {/* ROUTINE FORM MODAL */}
        {routineFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={editingRoutineId ? 'Edit routine' : 'Create routine'}>
            <Card padding="lg" className="w-full max-w-md space-y-4 max-h-[90vh] overflow-y-auto">
              <h2 className="text-base font-semibold text-landing-text-primary">
                {editingRoutineId ? 'Edit Routine' : 'New Routine'}
              </h2>
              <form onSubmit={saveRoutine} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">Name</label>
                  <input
                    type="text"
                    required
                    value={routineName}
                    onChange={(e) => setRoutineName(e.target.value)}
                    placeholder="e.g. Morning Routine"
                    className="w-full px-3 py-2 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Description (optional)</label>
                  <input
                    type="text"
                    value={routineDesc}
                    onChange={(e) => setRoutineDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium mb-1">Category</label>
                    <select
                      value={routineCategory}
                      onChange={(e) => setRoutineCategory(e.target.value as HabitCategory)}
                      className="w-full px-2.5 py-2 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    >
                      {HABIT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Preferred time</label>
                    <input
                      type="time"
                      value={routineTime}
                      onChange={(e) => setRoutineTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium mb-1">Scheduled Days</label>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_SHORT_LABELS.map((label, idx) => {
                      const active = routineWeekdays.includes(idx)
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() =>
                            setRoutineWeekdays((prev) =>
                              prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort()
                            )
                          }
                          className={`px-2 py-1 rounded border text-[11px] font-medium ${
                            active
                              ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                              : 'border-landing-border-subtle text-landing-text-secondary'
                          }`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="space-y-2 pt-1">
                  <label className="block font-medium">Steps ({routineSteps.length})</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newStepTitle}
                      onChange={(e) => setNewStepTitle(e.target.value)}
                      placeholder="Add step..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                    />
                    <input
                      type="number"
                      min={1}
                      max={480}
                      value={newStepDuration}
                      onChange={(e) => setNewStepDuration(e.target.value)}
                      className="w-16 px-2 py-1.5 rounded-landing-control border border-landing-border-subtle bg-white dark:bg-zinc-950"
                      aria-label="Step duration minutes"
                    />
                    <Button type="button" variant="secondary" size="xs" onClick={addRoutineStep}>
                      Add
                    </Button>
                  </div>
                  <ul className="space-y-1">
                    {routineSteps.map((s, idx) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-landing-inset border border-landing-border-subtle"
                      >
                        <span className="truncate flex-1">{idx + 1}. {s.title} {s.durationMinutes ? `(${s.durationMinutes}m)` : ''}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => moveStep(idx, -1)} className="px-1 text-landing-text-tertiary hover:text-landing-text-primary" aria-label="Move step up">↑</button>
                          <button type="button" onClick={() => moveStep(idx, 1)} className="px-1 text-landing-text-tertiary hover:text-landing-text-primary" aria-label="Move step down">↓</button>
                          <button type="button" onClick={() => setRoutineSteps((prev) => prev.filter((item) => item.id !== s.id))} className="px-1 text-landing-text-tertiary hover:text-landing-text-primary" aria-label="Remove step">×</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setRoutineFormOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    {editingRoutineId ? 'Save Changes' : 'Create Routine'}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
      </div>
    </div>
  )
}
