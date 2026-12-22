import { useMemo, useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import type { ActivityEvent, ActivityEventType } from '@/utils/productivityIntelligence'
import { Button, Card } from './ui'

interface ActivityTimelineViewProps {
  events: ActivityEvent[]
  todayStr: string
  onNavigateRoute: (route: string) => void
}

const FILTERS: { id: 'all' | ActivityEventType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'task', label: 'Tasks' },
  { id: 'focus', label: 'Focus' },
  { id: 'habit', label: 'Habits' },
  { id: 'routine', label: 'Routines' },
  { id: 'milestone', label: 'Milestones' },
]

const TYPE_LABELS: Record<ActivityEventType, string> = {
  task: 'Task',
  focus: 'Focus',
  habit: 'Habit',
  routine: 'Routine',
  milestone: 'Milestone',
}

const PAGE_SIZE = 30

export default function ActivityTimelineView({
  events,
  todayStr,
  onNavigateRoute,
}: ActivityTimelineViewProps) {
  const [filter, setFilter] = useState<'all' | ActivityEventType>('all')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const yesterdayStr = useMemo(
    () => format(addDays(parseISO(`${todayStr}T00:00:00`), -1), 'yyyy-MM-dd'),
    [todayStr]
  )

  const filtered = useMemo(
    () => (filter === 'all' ? events : events.filter((e) => e.type === filter)),
    [events, filter]
  )

  const visibleEvents = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])

  const grouped = useMemo(() => {
    const map = new Map<string, ActivityEvent[]>()
    for (const ev of visibleEvents) {
      const list = map.get(ev.date) ?? []
      list.push(ev)
      map.set(ev.date, list)
    }
    return Array.from(map.entries())
  }, [visibleEvents])

  const formatDateHeading = (d: string) => {
    if (d === todayStr) return 'Today'
    if (d === yesterdayStr) return 'Yesterday'
    return d
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-landing-text-primary">
            Activity Timeline
          </h1>
          <p className="text-xs text-landing-text-secondary mt-0.5">
            Chronological record of completed tasks, focus sessions, habits, routines, and milestones.
          </p>
        </div>

        {/* Category Filter Pills */}
        <div role="tablist" aria-label="Filter activity" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const active = filter === f.id
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilter(f.id)
                  setVisibleCount(PAGE_SIZE)
                }}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                    : 'border-landing-border-subtle text-landing-text-secondary hover:text-landing-text-primary hover:border-landing-border-strong'
                }`}
              >
                {f.label}
              </button>
            )
          })}
        </div>

        {grouped.length === 0 ? (
          <Card variant="inset" padding="lg" className="text-center text-xs text-landing-text-secondary">
            No recorded activity matches this filter yet. Complete tasks, focus sessions, habits, or routines to populate your timeline.
          </Card>
        ) : (
          <div className="space-y-4">
            {grouped.map(([date, items]) => (
              <div key={date} className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider font-landing-mono text-landing-text-tertiary">
                  {formatDateHeading(date)}
                </h2>
                <ul className="space-y-1.5">
                  {items.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-landing-control bg-landing-card border border-landing-border-subtle text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 text-[10px] font-landing-mono uppercase px-1.5 py-0.5 rounded bg-landing-inset border border-landing-border-subtle text-landing-text-secondary">
                            {TYPE_LABELS[ev.type]}
                          </span>
                          <span className="font-medium text-landing-text-primary truncate">
                            {ev.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-landing-text-tertiary mt-0.5 truncate">
                          {ev.detail}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-landing-mono tabular-nums text-landing-text-tertiary">
                          {format(parseISO(ev.timestamp), 'HH:mm')}
                        </span>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => onNavigateRoute(ev.route)}
                        >
                          Open
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            {filtered.length > visibleCount && (
              <div className="pt-2 text-center">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                >
                  Show more ({filtered.length - visibleCount} remaining)
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
