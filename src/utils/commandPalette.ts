export type CommandCategory = 'Navigation' | 'Actions' | 'Projects' | 'Goals'

export interface CommandItem {
  id: string
  label: string
  category: CommandCategory
  keywords?: string[]
  icon: string
  shortcut?: string
  description?: string
  onExecute: () => void
}

const MAX_RECENT_COMMANDS = 5

export function getRecentCommandsStorageKey(userId: string | null | undefined): string | null {
  if (!userId || !userId.trim()) return null
  return `wkly_recent_commands_${userId.trim()}`
}

export function loadRecentCommandIds(
  storage: Pick<Storage, 'getItem'> | null,
  storageKey: string | null
): string[] {
  if (!storage || !storageKey) return []
  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      .slice(0, MAX_RECENT_COMMANDS)
  } catch {
    return []
  }
}

export function recordRecentCommandId(
  current: string[],
  commandId: string
): string[] {
  if (!commandId.trim()) return current
  return [commandId, ...current.filter((id) => id !== commandId)].slice(0, MAX_RECENT_COMMANDS)
}

export function saveRecentCommandIds(
  storage: Pick<Storage, 'setItem'> | null,
  storageKey: string | null,
  ids: string[]
): void {
  if (!storage || !storageKey) return
  try {
    storage.setItem(storageKey, JSON.stringify(ids.slice(0, MAX_RECENT_COMMANDS)))
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function filterCommands(
  commands: CommandItem[],
  query: string
): CommandItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return commands
  return commands.filter((cmd) => {
    if (cmd.label.toLowerCase().includes(q)) return true
    if (cmd.category.toLowerCase().includes(q)) return true
    if (cmd.description?.toLowerCase().includes(q)) return true
    if (cmd.keywords?.some((kw) => kw.toLowerCase().includes(q))) return true
    return false
  })
}

export interface GroupedCommands {
  label: string
  items: CommandItem[]
}

export function groupCommands(
  commands: CommandItem[],
  recentIds: string[],
  query: string
): GroupedCommands[] {
  const filtered = filterCommands(commands, query)
  const q = query.trim()
  const groups: GroupedCommands[] = []

  if (!q && recentIds.length > 0) {
    const byId = new Map(filtered.map((c) => [c.id, c]))
    const recentItems = recentIds
      .map((id) => byId.get(id))
      .filter((c): c is CommandItem => Boolean(c))
    if (recentItems.length > 0) {
      groups.push({ label: 'Recent', items: recentItems })
    }
  }

  const order: CommandCategory[] = ['Navigation', 'Actions', 'Projects', 'Goals']
  for (const cat of order) {
    const items = filtered.filter((c) => c.category === cat)
    if (items.length > 0) {
      groups.push({ label: cat, items })
    }
  }

  return groups
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false
  }
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (target.isContentEditable) return true
  return false
}
