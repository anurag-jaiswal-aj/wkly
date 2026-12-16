import { Task } from '@/types'
import { getPriorityRank } from './priorityUtils'

export type DailyPlanCategory = 'overdue' | 'today'

export interface DailyPlanRecommendation {
  task: Task
  category: DailyPlanCategory
  reason: string
}

export interface DailyPlanSummary {
  recommendations: DailyPlanRecommendation[]
  topRecommendation: DailyPlanRecommendation | null
  overdueCount: number
  dueTodayPendingCount: number
  highPriorityPendingCount: number
  totalPendingCount: number
  isOverloaded: boolean
}

function buildReason(task: Task, category: DailyPlanCategory): string {
  const parts: string[] = []
  if (category === 'overdue') {
    parts.push(`Overdue (due ${task.date})`)
  } else {
    parts.push('Due today')
  }
  if (task.priority === 'high') {
    parts.push('High priority')
  } else if (task.reminder_time && task.reminder_enabled !== false) {
    parts.push('Reminder set')
  }
  return parts.join(' · ')
}

export function buildDailyPlan(
  todayTasks: Task[],
  overdueTasks: Task[],
  todayStr: string
): DailyPlanSummary {
  const byId = new Map<string, Task>()
  for (const t of overdueTasks) {
    if (!t.completed) byId.set(t.id, t)
  }
  for (const t of todayTasks) {
    if (!t.completed && !byId.has(t.id)) byId.set(t.id, t)
  }

  const items: DailyPlanRecommendation[] = []
  let overdueCount = 0
  let dueTodayPendingCount = 0
  let highPriorityPendingCount = 0

  for (const task of byId.values()) {
    if (task.date > todayStr) continue
    const category: DailyPlanCategory = task.date < todayStr ? 'overdue' : 'today'
    if (category === 'overdue') {
      overdueCount += 1
    } else {
      dueTodayPendingCount += 1
    }
    if (task.priority === 'high') {
      highPriorityPendingCount += 1
    }
    items.push({
      task,
      category,
      reason: buildReason(task, category),
    })
  }

  items.sort((a, b) => {
    if (a.category !== b.category) {
      return a.category === 'overdue' ? -1 : 1
    }
    const rankDiff = getPriorityRank(b.task.priority) - getPriorityRank(a.task.priority)
    if (rankDiff !== 0) return rankDiff
    if (a.task.date !== b.task.date) return a.task.date.localeCompare(b.task.date)
    if (a.task.order_index !== b.task.order_index) return a.task.order_index - b.task.order_index
    if (a.task.created_at !== b.task.created_at) {
      return a.task.created_at.localeCompare(b.task.created_at)
    }
    return a.task.id.localeCompare(b.task.id)
  })

  const totalPendingCount = items.length
  const isOverloaded = totalPendingCount >= 8 || overdueCount >= 5

  return {
    recommendations: items,
    topRecommendation: items[0] ?? null,
    overdueCount,
    dueTodayPendingCount,
    highPriorityPendingCount,
    totalPendingCount,
    isOverloaded,
  }
}
