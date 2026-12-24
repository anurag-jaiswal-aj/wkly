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
