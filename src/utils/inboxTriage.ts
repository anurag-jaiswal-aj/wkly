const INBOX_TRIAGE_PREFIX = 'wkly_inbox_triage_v1'

export function getInboxTriageStorageKey(userId?: string | null): string {
  return `${INBOX_TRIAGE_PREFIX}:${userId || 'anon'}`
}

export function loadInboxTriageIds(storage: Pick<Storage, 'getItem'>, key: string): Set<string> {
  try {
    const raw = storage.getItem(key)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0))
  } catch {
    return new Set()
  }
}

export function saveInboxTriageIds(
  storage: Pick<Storage, 'setItem'>,
  key: string,
  ids: Set<string>
): void {
  try {
    storage.setItem(key, JSON.stringify(Array.from(ids)))
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function markTaskUntriaged(ids: Set<string>, taskId: string): Set<string> {
  if (!taskId || ids.has(taskId)) return ids
  const next = new Set(ids)
  next.add(taskId)
  return next
}

export function markTaskTriaged(ids: Set<string>, taskId: string): Set<string> {
  if (!ids.has(taskId)) return ids
  const next = new Set(ids)
  next.delete(taskId)
  return next
}

export function remapInboxTriageId(ids: Set<string>, oldId: string, newId: string): Set<string> {
  if (!ids.has(oldId)) return ids
  const next = new Set(ids)
  next.delete(oldId)
  if (newId) next.add(newId)
  return next
}
