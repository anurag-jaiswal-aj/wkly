import { DailyPlanRecommendation } from './dailyPlan'

export function getPersonalPlanStorageKey(
  userId: string | null | undefined,
  todayStr: string
): string {
  return `wkly_personal_plan_${userId || 'anon'}_${todayStr}`
}

export function loadPersonalPlanIds(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  storageKey: string
): string[] {
  if (!storage || !storageKey) return []
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const result: string[] = []
    for (const item of parsed) {
      if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
        seen.add(item)
        result.push(item)
      }
    }
    return result
  } catch {
    return []
  }
}

export function buildAllDailyPlansSnapshot(
  storage: Pick<Storage, 'length' | 'key' | 'getItem'> | null | undefined,
  userId: string | undefined,
  todayStr: string,
  personalPlanIds: string[]
): Record<string, string[]> {
  const allPlans: Record<string, string[]> = { [todayStr]: personalPlanIds }
  if (storage && userId) {
    const prefix = `wkly_personal_plan_${userId}_`
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i)
      if (k && k.startsWith(prefix)) {
        const d = k.slice(prefix.length)
        if (d !== todayStr) {
          allPlans[d] = loadPersonalPlanIds(storage, k)
        }
      }
    }
  }
  return allPlans
}

export function savePersonalPlanIds(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  storageKey: string,
  ids: string[]
): void {
  if (!storage || !storageKey) return
  try {
    const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.length > 0)))
    storage.setItem(storageKey, JSON.stringify(unique))
  } catch {
    // Ignore storage quota or security errors
  }
}

export function addToPersonalPlan(ids: string[], taskId: string): string[] {
  if (!taskId || ids.includes(taskId)) return ids
  return [...ids, taskId]
}

export function removeFromPersonalPlan(ids: string[], taskId: string): string[] {
  return ids.filter((id) => id !== taskId)
}

export function movePersonalPlanItem(
  ids: string[],
  index: number,
  direction: 'up' | 'down'
): string[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1
  if (index < 0 || index >= ids.length || targetIndex < 0 || targetIndex >= ids.length) {
    return ids
  }
  const next = [...ids]
  const [moved] = next.splice(index, 1)
  next.splice(targetIndex, 0, moved)
  return next
}

export interface ReconciledDailyPlan {
  myPlan: DailyPlanRecommendation[]
  suggested: DailyPlanRecommendation[]
  nextRecommended: DailyPlanRecommendation | null
}

export function reconcilePersonalPlan(
  personalIds: string[],
  recommendations: DailyPlanRecommendation[]
): ReconciledDailyPlan {
  const byId = new Map<string, DailyPlanRecommendation>()
  for (const rec of recommendations) {
    byId.set(rec.task.id, rec)
  }

  const myPlan: DailyPlanRecommendation[] = []
  const inMyPlan = new Set<string>()
  for (const id of personalIds) {
    const rec = byId.get(id)
    if (rec && !inMyPlan.has(id)) {
      myPlan.push(rec)
      inMyPlan.add(id)
    }
  }

  const suggested = recommendations.filter((rec) => !inMyPlan.has(rec.task.id))
  const nextRecommended = myPlan[0] ?? suggested[0] ?? null

  return { myPlan, suggested, nextRecommended }
}
