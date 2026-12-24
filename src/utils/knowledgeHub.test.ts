import {
  createCollection,
  createEmptyKnowledgeHubState,
  createNote,
  deduplicateTags,
  deleteCollectionSafe,
  deleteNote,
  getKnowledgeHubStorageKey,
  linkNoteToEntity,
  loadKnowledgeHubState,
  renameCollection,
  saveKnowledgeHubState,
  searchAndFilterNotes,
  unlinkNoteFromEntity,
  updateNote,
} from './knowledgeHub'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg)
}

function test(name: string, fn: () => void) {
  fn()
  console.log(`[PASS] ${name}`)
}

test('note lifecycle: create, update with version conflict detection, pin, archive, delete', () => {
  let state = createEmptyKnowledgeHubState()
  const created = createNote(state, { title: 'Architecture Notes', content: '## Overview\nInitial draft' })
  state = created.state
  const noteId = created.note.id

  assert(state.notes.length === 1, 'note created')
  assert(created.note.version === 1, 'initial version 1')

  // Valid update increments version
  const up1 = updateNote(state, noteId, { content: '## Overview\nUpdated draft', pinned: true }, 1)
  assert(!up1.conflict, 'no conflict on matching version')
  state = up1.state
  assert(state.notes[0].version === 2, 'version incremented to 2')
  assert(state.notes[0].pinned === true, 'pinned')

  // Stale version update is rejected as conflict
  const stale = updateNote(state, noteId, { content: 'Stale overwrite' }, 1)
  assert(stale.conflict === true, 'conflict detected for stale version')
  assert(stale.state.notes[0].content === '## Overview\nUpdated draft', 'content preserved on conflict')

  // Archive & restore
  state = updateNote(state, noteId, { archived: true }).state
  assert(searchAndFilterNotes(state, { view: 'all' }).length === 0, 'archived excluded from all')
  assert(searchAndFilterNotes(state, { view: 'archived' }).length === 1, 'archived visible in archived')

  state = updateNote(state, noteId, { archived: false }).state
  assert(searchAndFilterNotes(state, { view: 'all' }).length === 1, 'restored to all')

  // Delete
  state = deleteNote(state, noteId)
  assert(state.notes.length === 0, 'deleted')
})

test('collections & tag deduplication: safe collection deletion preserves notes', () => {
  let state = createEmptyKnowledgeHubState()
  const colRes = createCollection(state, 'Engineering')
  state = colRes.state
  const colId = colRes.collection.id

  const noteRes = createNote(state, {
    title: 'API Design',
    collectionId: colId,
    tags: ['Backend', 'backend', '  API  ', 'api'],
  })
  state = noteRes.state

  assert(
    JSON.stringify(noteRes.note.tags) === JSON.stringify(['Backend', 'API']),
    'tags deduplicated case-insensitively'
  )

  state = renameCollection(state, colId, 'Platform Engineering')
  assert(state.collections[0].name === 'Platform Engineering', 'collection renamed')

  state = deleteCollectionSafe(state, colId)
  assert(state.collections.length === 0, 'collection deleted')
  assert(state.notes.length === 1, 'note preserved')
  assert(state.notes[0].collectionId === null, 'note unassigned safely')
})

test('search & filtering across title, content, tags, and collections', () => {
  let state = createEmptyKnowledgeHubState()
  const col = createCollection(state, 'Study')
  state = col.state

  state = createNote(state, {
    title: 'React Hooks',
    content: 'useEffect cleanup patterns',
    collectionId: col.collection.id,
    tags: ['frontend'],
  }).state

  state = createNote(state, {
    title: 'Database Indexing',
    content: 'B-tree and React query caching',
    tags: ['postgres'],
  }).state

  const byTitle = searchAndFilterNotes(state, { query: 'React' })
  assert(byTitle.length === 2, 'matches both')
  assert(byTitle[0].title === 'React Hooks', 'title match ranked first')

  const byTag = searchAndFilterNotes(state, { tag: 'POSTGRES' })
  assert(byTag.length === 1 && byTag[0].title === 'Database Indexing', 'tag filter case-insensitive')

  const byCol = searchAndFilterNotes(state, { query: 'Study' })
  assert(byCol.length === 1 && byCol[0].title === 'React Hooks', 'collection name searchable')

  assert(deduplicateTags([' A ', 'a', 'B']).length === 2, 'deduplicateTags helper works')
})

test('contextual linking: tasks, projects, goals with duplicate prevention and unlink', () => {
  let state = createEmptyKnowledgeHubState()
  const n = createNote(state, { title: 'Sprint Plan' })
  state = n.state
  const id = n.note.id

  state = linkNoteToEntity(state, id, 'task', 'task-1')
  state = linkNoteToEntity(state, id, 'task', 'task-1') // duplicate
  state = linkNoteToEntity(state, id, 'project', 'proj-1')
  state = linkNoteToEntity(state, id, 'goal', 'goal-1')

  assert(state.notes[0].linkedTaskIds.length === 1, 'no duplicate task links')
  assert(state.notes[0].linkedProjectIds.length === 1, 'project linked')
  assert(state.notes[0].linkedGoalIds.length === 1, 'goal linked')

  state = unlinkNoteFromEntity(state, id, 'task', 'task-1')
  assert(state.notes[0].linkedTaskIds.length === 0, 'task unlinked')
  assert(state.notes[0].linkedProjectIds.length === 1, 'other links intact')
})

test('user-scoped persistence isolation', () => {
  const store = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v)
    },
  }
  let state = createEmptyKnowledgeHubState()
  state = createNote(state, { title: 'User A Secret' }).state
  saveKnowledgeHubState(mockStorage, 'user-a', state)

  assert(getKnowledgeHubStorageKey('user-a') !== getKnowledgeHubStorageKey('user-b'), 'distinct keys')
  assert(loadKnowledgeHubState(mockStorage, 'user-a').notes.length === 1, 'user A loaded')
  assert(loadKnowledgeHubState(mockStorage, 'user-b').notes.length === 0, 'user B isolated')
})

import { migrateLegacyKnowledgeHub } from './knowledgeHub'
import { applyPersonalBackup, exportPersonalBackup } from './personalBackup'

test('M237 legacy migration is idempotent and normalizes data', () => {
  const store = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v)
    },
    removeItem: (k: string) => {
      store.delete(k)
    },
    get length() {
      return store.size
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  }

  store.set(
    getKnowledgeHubStorageKey('user-m'),
    JSON.stringify({
      schemaVersion: 1,
      notes: [
        {
          id: 'n1',
          title: '  Legacy Note  ',
          content: 'Body',
          collectionId: null,
          tags: ['React', 'react'],
          pinned: false,
          archived: false,
          linkedTaskIds: ['t1', 't1'],
          linkedProjectIds: [],
          linkedGoalIds: [],
          version: 1,
          createdAt: '2026-12-24T00:00:00.000Z',
          updatedAt: '2026-12-24T00:00:00.000Z',
        },
      ],
      collections: [],
    })
  )

  const first = migrateLegacyKnowledgeHub(mockStorage, 'user-m')
  assert(first.migrated === true && first.noteCount === 1, 'first migration runs')

  const loaded = loadKnowledgeHubState(mockStorage, 'user-m')
  assert(loaded.notes[0].title === 'Legacy Note', 'title trimmed')
  assert(loaded.notes[0].tags.length === 1, 'tags deduplicated')
  assert(loaded.notes[0].linkedTaskIds.length === 1, 'links deduplicated')

  const second = migrateLegacyKnowledgeHub(mockStorage, 'user-m')
  assert(second.migrated === false, 'second migration is idempotent no-op')
})

test('backup export and restore preserves Knowledge Hub notes, collections, and links', () => {
  const store = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v)
    },
    removeItem: (k: string) => {
      store.delete(k)
    },
    get length() {
      return store.size
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  }

  let kh = createEmptyKnowledgeHubState()
  const col = createCollection(kh, 'Architecture')
  kh = col.state
  kh = createNote(kh, {
    title: 'Sync Design',
    content: 'Details',
    collectionId: col.collection.id,
    tags: ['sync'],
    linkedProjectIds: ['proj-1'],
  }).state
  saveKnowledgeHubState(mockStorage, 'user-1', kh)

  const exported = exportPersonalBackup(mockStorage, 'user-1')
  assert(exported.ok === true && exported.backup, 'export succeeded')
  assert(exported.backup.categories.includes('knowledgeHub'), 'knowledgeHub category included')
  assert(exported.backup.data.knowledgeHub?.notes.length === 1, 'note exported')

  // Clear and restore
  store.clear()
  const restored = applyPersonalBackup(mockStorage, exported.backup, 'user-1', 'replace')
  assert(restored.ok === true, 'restore succeeded')
  const loaded = loadKnowledgeHubState(mockStorage, 'user-1')
  assert(loaded.notes.length === 1 && loaded.notes[0].title === 'Sync Design', 'note restored')
  assert(loaded.collections.length === 1 && loaded.collections[0].name === 'Architecture', 'collection restored')
  assert(loaded.notes[0].linkedProjectIds[0] === 'proj-1', 'project link restored')
})

import { mergeWorkspaceCategory } from '../lib/workspaceMerge'
import { WORKSPACE_CATEGORIES } from '../lib/workspaceStateRepo'

test('knowledge_hub is registered in WORKSPACE_CATEGORIES and merges 3-way without losing independent notes', () => {
  assert(WORKSPACE_CATEGORIES.includes('knowledge_hub'), 'knowledge_hub in WORKSPACE_CATEGORIES')

  const base = {
    schemaVersion: 1,
    notes: [
      { id: 'n1', title: 'Base', content: 'v1', updatedAt: '2026-12-24T00:00:00.000Z' },
    ],
    collections: [],
  }
  const local = {
    schemaVersion: 1,
    notes: [
      { id: 'n1', title: 'Base', content: 'v1', updatedAt: '2026-12-24T00:00:00.000Z' },
      { id: 'n-local', title: 'Local Note', content: 'a', updatedAt: '2026-12-24T01:00:00.000Z' },
    ],
    collections: [],
  }
  const remote = {
    schemaVersion: 1,
    notes: [
      { id: 'n1', title: 'Base', content: 'v1', updatedAt: '2026-12-24T00:00:00.000Z' },
      { id: 'n-remote', title: 'Remote Note', content: 'b', updatedAt: '2026-12-24T02:00:00.000Z' },
    ],
    collections: [],
  }

  const merged = mergeWorkspaceCategory('knowledge_hub', base, local, remote)
  const mergedNotes = (merged.merged as { notes: Array<{ id: string }> }).notes
  assert(mergedNotes.some((n) => n.id === 'n-local'), 'local note preserved')
  assert(mergedNotes.some((n) => n.id === 'n-remote'), 'remote note preserved')
})

test('older backup without knowledgeHub does not erase existing Knowledge Hub notes', () => {
  const store = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v)
    },
    removeItem: (k: string) => {
      store.delete(k)
    },
    get length() {
      return store.size
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  }

  const kh = createNote(createEmptyKnowledgeHubState(), {
    title: 'Existing Note',
    linkedGoalIds: ['goal-1'],
  }).state
  saveKnowledgeHubState(mockStorage, 'user-1', kh)

  const exported = exportPersonalBackup(mockStorage, 'user-1')
  assert(exported.ok === true && exported.backup, 'export ok')
  // Simulate older backup without knowledgeHub
  delete exported.backup.data.knowledgeHub
  exported.backup.categories = exported.backup.categories.filter((c) => c !== 'knowledgeHub')

  const restored = applyPersonalBackup(mockStorage, exported.backup, 'user-1', 'merge')
  assert(restored.ok === true, 'older backup restore ok')
  const after = loadKnowledgeHubState(mockStorage, 'user-1')
  assert(after.notes.length === 1 && after.notes[0].title === 'Existing Note', 'existing note preserved')
  assert(after.notes[0].linkedGoalIds[0] === 'goal-1', 'goal link preserved')
})

test('knowledge_hub 3-way merge handles concurrent note edits, collection renames, and archive-vs-edit safely', () => {
  const base = {
    schemaVersion: 1,
    notes: [
      {
        id: 'n1',
        title: 'Shared Note',
        content: 'v1',
        collectionId: null,
        tags: ['a'],
        pinned: false,
        archived: false,
        updatedAt: '2026-12-24T00:00:00.000Z',
      },
    ],
    collections: [
      { id: 'c1', name: 'Col v1', description: null, updatedAt: '2026-12-24T00:00:00.000Z' },
    ],
  }
  const local = {
    schemaVersion: 1,
    notes: [
      {
        id: 'n1',
        title: 'Shared Note',
        content: 'local edit',
        collectionId: null,
        tags: ['a', 'local'],
        pinned: false,
        archived: false,
        updatedAt: '2026-12-24T01:00:00.000Z',
      },
    ],
    collections: [
      { id: 'c1', name: 'Col Local', description: null, updatedAt: '2026-12-24T01:00:00.000Z' },
    ],
  }
  const remote = {
    schemaVersion: 1,
    notes: [
      {
        id: 'n1',
        title: 'Shared Note',
        content: 'remote edit',
        collectionId: null,
        tags: ['a'],
        pinned: false,
        archived: true,
        updatedAt: '2026-12-24T02:00:00.000Z',
      },
    ],
    collections: [
      { id: 'c1', name: 'Col Remote', description: null, updatedAt: '2026-12-24T02:00:00.000Z' },
    ],
  }

  const res = mergeWorkspaceCategory('knowledge_hub', base, local, remote)
  assert(res.conflicts.length >= 1, 'concurrent same-entity edits surface conflicts')
  assert(res.needsWrite === true, 'needsWrite set')
})

import {
  acknowledgeDurableWorkspaceMutation,
  enqueueDurableWorkspaceMutation,
  loadDurableWorkspaceOutbox,
  recordDurableWorkspaceFailure,
} from '../lib/workspaceSyncScheduler'

test('durable workspace outbox persists across reload, retains failures, and isolates users', () => {
  const store = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v)
    },
  }

  const first = enqueueDurableWorkspaceMutation('user-1', 'knowledge_hub', mockStorage)
  assert(first !== null && first.category === 'knowledge_hub', 'enqueued knowledge_hub')

  // Duplicate enqueue for same category preserves original mutationId
  const second = enqueueDurableWorkspaceMutation('user-1', 'knowledge_hub', mockStorage)
  assert(second?.mutationId === first?.mutationId, 'idempotent mutationId preserved')

  // User isolation
  assert(loadDurableWorkspaceOutbox('user-2', mockStorage).length === 0, 'user-2 isolated')

  // Failure retention
  recordDurableWorkspaceFailure('user-1', 'knowledge_hub', 'NetworkError', mockStorage)
  const afterFail = loadDurableWorkspaceOutbox('user-1', mockStorage)
  assert(afterFail.length === 1 && afterFail[0].attempts === 1 && afterFail[0].lastError === 'NetworkError', 'failure retained')

  // Acknowledgement removes entry
  acknowledgeDurableWorkspaceMutation('user-1', 'knowledge_hub', mockStorage)
  assert(loadDurableWorkspaceOutbox('user-1', mockStorage).length === 0, 'acknowledged entry cleared')
})

test('M250: linkNoteToEntity links created task to originating note without duplicates', () => {
  const base = { schemaVersion: 1 as const, notes: [], collections: [] }
  const { state: s1, note } = createNote(base, { title: 'Spec Note', content: 'Details' })
  const s2 = linkNoteToEntity(s1, note.id, 'task', 'task-m250-1')
  const s3 = linkNoteToEntity(s2, note.id, 'task', 'task-m250-1')
  const linked = s3.notes.find((n) => n.id === note.id)!
  assert(linked.linkedTaskIds.length === 1 && linked.linkedTaskIds[0] === 'task-m250-1', 'no duplicate task links')
})

test('M252.6: merge restore preserves existing Knowledge Hub notes/collections and avoids duplicates', () => {
  const map = new Map<string, string>()
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v) },
    removeItem: (k: string) => { map.delete(k) },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size },
    clear: () => map.clear(),
  }
  const uid = 'user-m252-6'
  const existingNote = {
    id: 'note-existing',
    title: 'Existing Note',
    content: 'Keep me',
    collectionId: 'col-existing',
    tags: [],
    pinned: false,
    archived: false,
    linkedTaskIds: [],
    linkedProjectIds: [],
    linkedGoalIds: [],
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    version: 1,
  }
  const existingCol = {
    id: 'col-existing',
    name: 'Existing Collection',
    description: null,
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  }
  saveKnowledgeHubState(storage, uid, {
    schemaVersion: 1,
    notes: [existingNote],
    collections: [existingCol],
  })

  const importedBackup = {
    format: 'wkly-personal-backup' as const,
    schemaVersion: 1 as const,
    app: 'wkly' as const,
    exportedAt: '2026-12-24T00:00:00Z',
    sourceUserId: uid,
    categories: ['knowledgeHub' as const],
    data: {
      personalPlans: {},
      taskEstimates: {},
      dailyCapacities: {},
      focusHistory: [],
      dismissedCalibrations: {},
      knowledgeHub: {
        schemaVersion: 1 as const,
        notes: [
          existingNote,
          { ...existingNote, id: 'note-imported', title: 'Imported Note', collectionId: 'col-imported' },
        ],
        collections: [
          existingCol,
          { ...existingCol, id: 'col-imported', name: 'Imported Collection' },
        ],
      },
    },
  }

  const res = applyPersonalBackup(storage, importedBackup, uid, 'merge')
  assert(res.ok, 'merge restore succeeded')
  const merged = loadKnowledgeHubState(storage, uid)
  assert(merged.notes.length === 2, 'merged notes has both existing and imported without duplicate')
  assert(merged.collections.length === 2, 'merged collections has both existing and imported without duplicate')
})
