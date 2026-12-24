export const KNOWLEDGE_HUB_SCHEMA_VERSION = 1 as const
export const KNOWLEDGE_SYNC_CHANNEL = 'wkly-knowledge-sync'
export const KNOWLEDGE_UPDATED_EVENT = 'wkly-knowledge-updated'

export interface KnowledgeNote {
  id: string
  title: string
  content: string
  collectionId: string | null
  tags: string[]
  pinned: boolean
  archived: boolean
  linkedTaskIds: string[]
  linkedProjectIds: string[]
  linkedGoalIds: string[]
  version: number
  createdAt: string
  updatedAt: string
}

export interface KnowledgeCollection {
  id: string
  name: string
  description: string | null
  createdAt: string
  updatedAt: string
}

export interface KnowledgeHubState {
  schemaVersion: typeof KNOWLEDGE_HUB_SCHEMA_VERSION
  notes: KnowledgeNote[]
  collections: KnowledgeCollection[]
}

export type KnowledgeViewFilter = 'all' | 'recent' | 'pinned' | 'archived'
export type KnowledgeSortBy = 'updatedAt' | 'createdAt' | 'title'

export function getKnowledgeHubStorageKey(userId: string | null | undefined): string {
  const uid = userId?.trim() || 'anon'
  return `wkly_knowledge_hub_v1_${uid}`
}

export function createEmptyKnowledgeHubState(): KnowledgeHubState {
  return {
    schemaVersion: KNOWLEDGE_HUB_SCHEMA_VERSION,
    notes: [],
    collections: [],
  }
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function normalizeTag(tag: string): string {
  return tag.trim().replace(/\s+/g, ' ')
}

export function deduplicateTags(tags: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of tags) {
    const clean = normalizeTag(raw)
    if (!clean) continue
    const lower = clean.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    result.push(clean)
  }
  return result
}

export function loadKnowledgeHubState(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined
): KnowledgeHubState {
  if (!storage) return createEmptyKnowledgeHubState()
  try {
    const raw = storage.getItem(getKnowledgeHubStorageKey(userId))
    if (!raw) return createEmptyKnowledgeHubState()
    const parsed = JSON.parse(raw) as Partial<KnowledgeHubState>
    return {
      schemaVersion: KNOWLEDGE_HUB_SCHEMA_VERSION,
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      collections: Array.isArray(parsed.collections) ? parsed.collections : [],
    }
  } catch {
    return createEmptyKnowledgeHubState()
  }
}

export function saveKnowledgeHubState(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string | null | undefined,
  state: KnowledgeHubState
): void {
  if (!storage) return
  try {
    storage.setItem(getKnowledgeHubStorageKey(userId), JSON.stringify(state))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(KNOWLEDGE_UPDATED_EVENT, { detail: { userId: userId ?? null } }))
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(KNOWLEDGE_SYNC_CHANNEL)
      ch.postMessage({ type: 'knowledge-updated', userId: userId ?? null })
      ch.close()
    }
  } catch {
    // Ignore quota errors
  }
}

export function createNote(
  state: KnowledgeHubState,
  input: {
    title: string
    content?: string
    collectionId?: string | null
    tags?: string[]
    linkedTaskIds?: string[]
    linkedProjectIds?: string[]
    linkedGoalIds?: string[]
  },
  nowIso: string = new Date().toISOString()
): { state: KnowledgeHubState; note: KnowledgeNote } {
  const note: KnowledgeNote = {
    id: makeId('note'),
    title: input.title.trim() || 'Untitled Note',
    content: input.content ?? '',
    collectionId: input.collectionId ?? null,
    tags: deduplicateTags(input.tags ?? []),
    pinned: false,
    archived: false,
    linkedTaskIds: Array.from(new Set(input.linkedTaskIds ?? [])),
    linkedProjectIds: Array.from(new Set(input.linkedProjectIds ?? [])),
    linkedGoalIds: Array.from(new Set(input.linkedGoalIds ?? [])),
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  }
  return {
    state: { ...state, notes: [note, ...state.notes] },
    note,
  }
}

export function updateNote(
  state: KnowledgeHubState,
  noteId: string,
  patch: Partial<Omit<KnowledgeNote, 'id' | 'createdAt' | 'version'>>,
  expectedVersion?: number,
  nowIso: string = new Date().toISOString()
): { state: KnowledgeHubState; conflict: boolean } {
  const existing = state.notes.find((n) => n.id === noteId)
  if (!existing) return { state, conflict: false }
  if (typeof expectedVersion === 'number' && existing.version !== expectedVersion) {
    return { state, conflict: true }
  }
  const updated: KnowledgeNote = {
    ...existing,
    ...patch,
    tags: patch.tags !== undefined ? deduplicateTags(patch.tags) : existing.tags,
    linkedTaskIds: patch.linkedTaskIds !== undefined ? Array.from(new Set(patch.linkedTaskIds)) : existing.linkedTaskIds,
    linkedProjectIds: patch.linkedProjectIds !== undefined ? Array.from(new Set(patch.linkedProjectIds)) : existing.linkedProjectIds,
    linkedGoalIds: patch.linkedGoalIds !== undefined ? Array.from(new Set(patch.linkedGoalIds)) : existing.linkedGoalIds,
    version: existing.version + 1,
    updatedAt: nowIso,
  }
  return {
    state: {
      ...state,
      notes: state.notes.map((n) => (n.id === noteId ? updated : n)),
    },
    conflict: false,
  }
}

export function deleteNote(state: KnowledgeHubState, noteId: string): KnowledgeHubState {
  return {
    ...state,
    notes: state.notes.filter((n) => n.id !== noteId),
  }
}

export function createCollection(
  state: KnowledgeHubState,
  name: string,
  description: string | null = null,
  nowIso: string = new Date().toISOString()
): { state: KnowledgeHubState; collection: KnowledgeCollection } {
  const collection: KnowledgeCollection = {
    id: makeId('col'),
    name: name.trim() || 'Untitled Collection',
    description,
    createdAt: nowIso,
    updatedAt: nowIso,
  }
  return {
    state: { ...state, collections: [...state.collections, collection] },
    collection,
  }
}

export function renameCollection(
  state: KnowledgeHubState,
  collectionId: string,
  name: string,
  description?: string | null,
  nowIso: string = new Date().toISOString()
): KnowledgeHubState {
  return {
    ...state,
    collections: state.collections.map((c) =>
      c.id === collectionId
        ? {
            ...c,
            name: name.trim() || c.name,
            description: description !== undefined ? description : c.description,
            updatedAt: nowIso,
          }
        : c
    ),
  }
}

export function deleteCollectionSafe(state: KnowledgeHubState, collectionId: string): KnowledgeHubState {
  return {
    ...state,
    collections: state.collections.filter((c) => c.id !== collectionId),
    notes: state.notes.map((n) => (n.collectionId === collectionId ? { ...n, collectionId: null } : n)),
  }
}

export function linkNoteToEntity(
  state: KnowledgeHubState,
  noteId: string,
  entityType: 'task' | 'project' | 'goal',
  entityId: string
): KnowledgeHubState {
  const note = state.notes.find((n) => n.id === noteId)
  if (!note) return state
  if (entityType === 'task') {
    if (note.linkedTaskIds.includes(entityId)) return state
    return updateNote(state, noteId, { linkedTaskIds: [...note.linkedTaskIds, entityId] }).state
  }
  if (entityType === 'project') {
    if (note.linkedProjectIds.includes(entityId)) return state
    return updateNote(state, noteId, { linkedProjectIds: [...note.linkedProjectIds, entityId] }).state
  }
  if (note.linkedGoalIds.includes(entityId)) return state
  return updateNote(state, noteId, { linkedGoalIds: [...note.linkedGoalIds, entityId] }).state
}

export function unlinkNoteFromEntity(
  state: KnowledgeHubState,
  noteId: string,
  entityType: 'task' | 'project' | 'goal',
  entityId: string
): KnowledgeHubState {
  const note = state.notes.find((n) => n.id === noteId)
  if (!note) return state
  if (entityType === 'task') {
    return updateNote(state, noteId, {
      linkedTaskIds: note.linkedTaskIds.filter((id) => id !== entityId),
    }).state
  }
  if (entityType === 'project') {
    return updateNote(state, noteId, {
      linkedProjectIds: note.linkedProjectIds.filter((id) => id !== entityId),
    }).state
  }
  return updateNote(state, noteId, {
    linkedGoalIds: note.linkedGoalIds.filter((id) => id !== entityId),
  }).state
}

export function getKnowledgeHubMigrationKey(userId: string | null | undefined): string {
  const uid = userId?.trim() || 'anon'
  return `wkly_knowledge_hub_migrated_v1_${uid}`
}

export function migrateLegacyKnowledgeHub(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  userId: string | null | undefined
): { migrated: boolean; noteCount: number; collectionCount: number } {
  if (!storage) return { migrated: false, noteCount: 0, collectionCount: 0 }
  const migKey = getKnowledgeHubMigrationKey(userId)
  if (storage.getItem(migKey) === '1') {
    return { migrated: false, noteCount: 0, collectionCount: 0 }
  }
  const current = loadKnowledgeHubState(storage, userId)
  // Normalize & persist safely
  const normalized: KnowledgeHubState = {
    schemaVersion: KNOWLEDGE_HUB_SCHEMA_VERSION,
    notes: current.notes.map((n) => ({
      ...n,
      title: (n.title || 'Untitled Note').trim(),
      content: typeof n.content === 'string' ? n.content : '',
      tags: deduplicateTags(Array.isArray(n.tags) ? n.tags : []),
      linkedTaskIds: Array.from(new Set(Array.isArray(n.linkedTaskIds) ? n.linkedTaskIds : [])),
      linkedProjectIds: Array.from(new Set(Array.isArray(n.linkedProjectIds) ? n.linkedProjectIds : [])),
      linkedGoalIds: Array.from(new Set(Array.isArray(n.linkedGoalIds) ? n.linkedGoalIds : [])),
      version: typeof n.version === 'number' && n.version >= 1 ? n.version : 1,
    })),
    collections: current.collections.map((c) => ({
      ...c,
      name: (c.name || 'Untitled Collection').trim(),
      description: c.description ?? null,
    })),
  }
  saveKnowledgeHubState(storage, userId, normalized)
  try {
    storage.setItem(migKey, '1')
  } catch {
    // Ignore
  }
  return {
    migrated: true,
    noteCount: normalized.notes.length,
    collectionCount: normalized.collections.length,
  }
}

export function searchAndFilterNotes(
  state: KnowledgeHubState,
  options: {
    query?: string
    view?: KnowledgeViewFilter
    collectionId?: string | null
    tag?: string | null
    linkedProjectId?: string | null
    linkedTaskId?: string | null
    sortBy?: KnowledgeSortBy
  } = {}
): KnowledgeNote[] {
  const q = (options.query ?? '').trim().toLowerCase()
  const view = options.view ?? 'all'
  const sortBy = options.sortBy ?? 'updatedAt'
  const colMap = new Map(state.collections.map((c) => [c.id, c.name.toLowerCase()]))

  const filtered = state.notes.filter((note) => {
    if (view === 'archived') {
      if (!note.archived) return false
    } else {
      if (note.archived) return false
      if (view === 'pinned' && !note.pinned) return false
    }
    if (options.collectionId && note.collectionId !== options.collectionId) return false
    if (options.tag && !note.tags.some((t) => t.toLowerCase() === options.tag!.toLowerCase())) return false
    if (options.linkedProjectId && !note.linkedProjectIds.includes(options.linkedProjectId)) return false
    if (options.linkedTaskId && !note.linkedTaskIds.includes(options.linkedTaskId)) return false

    if (q) {
      const qNoHash = q.startsWith('#') ? q.slice(1) : q
      const colName = note.collectionId ? colMap.get(note.collectionId) ?? '' : ''
      const inTitle = note.title.toLowerCase().includes(q)
      const inContent = note.content.toLowerCase().includes(q)
      const inTags = note.tags.some((t) => {
        const tl = t.toLowerCase()
        return tl.includes(q) || (qNoHash.length > 0 && tl.includes(qNoHash))
      })
      const inCol = colName.includes(q)
      if (!inTitle && !inContent && !inTags && !inCol) return false
    }
    return true
  })

  return filtered.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (q) {
      const aTitle = a.title.toLowerCase().includes(q)
      const bTitle = b.title.toLowerCase().includes(q)
      if (aTitle !== bTitle) return aTitle ? -1 : 1
    }
    if (sortBy === 'title') return a.title.localeCompare(b.title)
    if (sortBy === 'createdAt') return b.createdAt.localeCompare(a.createdAt)
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}
