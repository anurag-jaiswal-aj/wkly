import { addDays, format, isValid, parseISO } from 'date-fns'
import { Tag, Task } from '@/types'
import { calculateNextOrderIndex } from './dndUtils'

export const TASK_TEMPLATES_SCHEMA_VERSION = 1 as const

export interface TemplateSubtask {
  title: string
  order_index: number
}

export interface TemplateTaskItem {
  title: string
  description?: string | null
  priority?: 'low' | 'medium' | 'high' | null
  estimatedMinutes?: number | null
  tagIds?: string[]
  subtasks?: TemplateSubtask[]
  order_index: number
  dayOffset?: number
}

export interface TaskTemplate {
  id: string
  name: string
  description?: string | null
  items: TemplateTaskItem[]
  createdAt: string
  updatedAt: string
}

interface StoredTaskTemplatesV1 {
  version: typeof TASK_TEMPLATES_SCHEMA_VERSION
  templates: TaskTemplate[]
}

export interface InstantiationPlanItem {
  resolvedDate: string
  taskPayload: Omit<Task, 'id' | 'user_id' | 'created_at'>
  subtasksPayload: Array<{ title: string; completed: boolean; order_index: number }>
  tagIds: string[]
  optimisticTags: Tag[]
  estimatedMinutes: number | null
}

export function getTaskTemplatesStorageKey(userId?: string | null): string {
  return `wkly_task_templates_${userId || 'anon'}`
}

function isValidPriority(val: unknown): val is 'low' | 'medium' | 'high' | null {
  return val === 'low' || val === 'medium' || val === 'high' || val === null
}

function sanitizeSubtasks(raw: unknown): TemplateSubtask[] {
  if (!Array.isArray(raw)) return []
  const result: TemplateSubtask[] = []
  for (const s of raw) {
    if (s && typeof s === 'object' && typeof (s as TemplateSubtask).title === 'string') {
      const title = (s as TemplateSubtask).title.trim()
      if (title.length > 0) {
        result.push({ title, order_index: result.length })
      }
    }
  }
  return result
}

function sanitizeItems(raw: unknown): TemplateTaskItem[] {
  if (!Array.isArray(raw)) return []
  const result: TemplateTaskItem[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const obj = item as Partial<TemplateTaskItem>
    const title = typeof obj.title === 'string' ? obj.title.trim() : ''
    if (!title) continue

    const estimatedMinutes =
      typeof obj.estimatedMinutes === 'number' &&
      Number.isFinite(obj.estimatedMinutes) &&
      obj.estimatedMinutes > 0
        ? Math.round(obj.estimatedMinutes)
        : null

    const dayOffset =
      typeof obj.dayOffset === 'number' && Number.isFinite(obj.dayOffset) && obj.dayOffset >= 0
        ? Math.floor(obj.dayOffset)
        : 0

    const tagIds = Array.isArray(obj.tagIds)
      ? Array.from(new Set(obj.tagIds.filter((id): id is string => typeof id === 'string' && id.length > 0)))
      : []

    result.push({
      title,
      description: typeof obj.description === 'string' && obj.description.trim() ? obj.description.trim() : null,
      priority: isValidPriority(obj.priority) ? obj.priority : 'medium',
      estimatedMinutes,
      tagIds,
      subtasks: sanitizeSubtasks(obj.subtasks),
      order_index: result.length,
      dayOffset,
    })
  }
  return result
}

export function sanitizeTaskTemplate(raw: unknown): TaskTemplate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const t = raw as Partial<TaskTemplate>
  const id = typeof t.id === 'string' ? t.id.trim() : ''
  const name = typeof t.name === 'string' ? t.name.trim() : ''
  if (!id || !name) return null
  const items = sanitizeItems(t.items)
  if (items.length === 0) return null

  return {
    id,
    name,
    description: typeof t.description === 'string' && t.description.trim() ? t.description.trim() : null,
    items,
    createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
    updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date().toISOString(),
  }
}

export function loadTaskTemplates(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  key: string
): TaskTemplate[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Partial<StoredTaskTemplatesV1>
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== TASK_TEMPLATES_SCHEMA_VERSION ||
      !Array.isArray(parsed.templates)
    ) {
      return []
    }

    const valid: TaskTemplate[] = []
    const seenIds = new Set<string>()
    for (const rawTpl of parsed.templates) {
      const sanitized = sanitizeTaskTemplate(rawTpl)
      if (!sanitized || seenIds.has(sanitized.id)) continue
      seenIds.add(sanitized.id)
      valid.push(sanitized)
    }
    return valid
  } catch {
    return []
  }
}

export function saveTaskTemplates(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  key: string,
  templates: TaskTemplate[]
): boolean {
  if (!storage) return false
  try {
    const payload: StoredTaskTemplatesV1 = {
      version: TASK_TEMPLATES_SCHEMA_VERSION,
      templates,
    }
    storage.setItem(key, JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

export function generateTemplateId(nowMs: number = Date.now()): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tpl-${crypto.randomUUID()}`
  }
  return `tpl-${nowMs}-${Math.random().toString(36).slice(2, 8)}`
}

export function createTemplateFromTask(
  task: Pick<Task, 'title' | 'description' | 'priority' | 'subtasks' | 'tags'>,
  templateName?: string,
  estimatedMinutes?: number | null,
  nowIso: string = new Date().toISOString()
): TaskTemplate {
  const cleanTitle = task.title.trim() || 'Untitled Task'
  const name = (templateName ?? cleanTitle).trim() || cleanTitle
  const subtasks: TemplateSubtask[] = (task.subtasks ?? [])
    .slice()
    .sort((a, b) => a.order_index - b.order_index)
    .map((s, idx) => ({ title: s.title.trim(), order_index: idx }))
    .filter((s) => s.title.length > 0)

  return {
    id: generateTemplateId(),
    name,
    description: null,
    items: [
      {
        title: cleanTitle,
        description: task.description ?? null,
        priority: task.priority ?? 'medium',
        estimatedMinutes:
          typeof estimatedMinutes === 'number' && estimatedMinutes > 0
            ? Math.round(estimatedMinutes)
            : null,
        tagIds: (task.tags ?? []).map((t) => t.id),
        subtasks,
        order_index: 0,
        dayOffset: 0,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  }
}

export function upsertTaskTemplate(
  templates: TaskTemplate[],
  template: TaskTemplate
): TaskTemplate[] {
  const sanitizedItems = sanitizeItems(template.items)
  if (sanitizedItems.length === 0 || !template.name.trim()) {
    return templates
  }
  const normalized: TaskTemplate = {
    ...template,
    name: template.name.trim(),
    description: template.description?.trim() || null,
    items: sanitizedItems,
  }
  const idx = templates.findIndex((t) => t.id === normalized.id)
  if (idx === -1) {
    return [normalized, ...templates]
  }
  const next = [...templates]
  next[idx] = normalized
  return next
}

export function deleteTaskTemplate(templates: TaskTemplate[], templateId: string): TaskTemplate[] {
  return templates.filter((t) => t.id !== templateId)
}

export function buildTemplateInstantiationPlan(
  template: TaskTemplate,
  targetDateStr: string,
  existingTasks: Pick<Task, 'date' | 'order_index'>[],
  availableTags: Tag[] = []
): InstantiationPlanItem[] {
  const baseDate = parseISO(targetDateStr)
  if (!isValid(baseDate)) return []
  const tagMap = new Map(availableTags.map((t) => [t.id, t]))
  const nextOrderByDate = new Map<string, number>()

  return template.items
    .slice()
    .sort((a, b) => a.order_index - b.order_index)
    .map((item) => {
      const resolvedDate = format(addDays(baseDate, item.dayOffset ?? 0), 'yyyy-MM-dd')
      const baseOrder =
        nextOrderByDate.get(resolvedDate) ?? calculateNextOrderIndex(existingTasks as Task[], resolvedDate)
      nextOrderByDate.set(resolvedDate, baseOrder + 1)

      const optimisticTags = (item.tagIds ?? [])
        .map((id) => tagMap.get(id))
        .filter((t): t is Tag => Boolean(t))

      return {
        resolvedDate,
        taskPayload: {
          title: item.title,
          description: item.description ?? null,
          date: resolvedDate,
          completed: false,
          order_index: baseOrder,
          priority: item.priority ?? 'medium',
          reminder_time: null,
          recurrence: null,
          recurrence_parent_id: null,
        },
        subtasksPayload: (item.subtasks ?? []).map((s, idx) => ({
          title: s.title,
          completed: false,
          order_index: idx,
        })),
        tagIds: optimisticTags.map((t) => t.id),
        optimisticTags,
        estimatedMinutes: item.estimatedMinutes ?? null,
      }
    })
}
