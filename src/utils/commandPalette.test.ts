import {
  filterCommands,
  getRecentCommandsStorageKey,
  groupCommands,
  loadRecentCommandIds,
  recordRecentCommandId,
  saveRecentCommandIds,
  type CommandItem,
} from './commandPalette'

function assertEqual<T>(actual: T, expected: T, msg?: string) {
  if (actual !== expected) {
    throw new Error(`${msg ?? 'Assertion failed'}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

console.log('=== Global Command Palette Unit Tests ===')

const noop = () => {}
const sample: CommandItem[] = [
  { id: 'nav-home', label: 'Open Home', category: 'Navigation', icon: 'home', keywords: ['overview'], onExecute: noop },
  { id: 'nav-planner', label: 'Open Planner', category: 'Navigation', icon: 'calendar_view_week', keywords: ['calendar', 'week'], onExecute: noop },
  { id: 'act-new', label: 'New Task', category: 'Actions', icon: 'add', keywords: ['create'], onExecute: noop },
  { id: 'proj-1', label: 'Product Launch', category: 'Projects', icon: 'folder', onExecute: noop },
]

// 1. Substring & keyword filtering
assertEqual(filterCommands(sample, '').length, 4)
assertEqual(filterCommands(sample, 'overview').length, 1)
assertEqual(filterCommands(sample, 'overview')[0].id, 'nav-home')
assertEqual(filterCommands(sample, 'launch')[0].id, 'proj-1')
assertEqual(filterCommands(sample, 'nonexistent').length, 0)
console.log('[PASS] 1. Substring and keyword filtering')

// 2. Grouping & recent commands ordering
const recent = recordRecentCommandId(recordRecentCommandId([], 'nav-planner'), 'act-new')
assertEqual(recent[0], 'act-new')
assertEqual(recent[1], 'nav-planner')
const grouped = groupCommands(sample, recent, '')
assertEqual(grouped[0].label, 'Recent')
assertEqual(grouped[0].items.length, 2)
assertEqual(grouped[0].items[0].id, 'act-new')
const groupedFiltered = groupCommands(sample, recent, 'launch')
assertEqual(groupedFiltered[0].label, 'Projects', 'Recent group hidden when searching')
console.log('[PASS] 2. Categorized grouping and recent ordering')

// 3. User-scoped persistence & malformed recovery
const mem = new Map<string, string>()
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v) },
}
const keyA = getRecentCommandsStorageKey('user-a')
const keyB = getRecentCommandsStorageKey('user-b')
assertEqual(getRecentCommandsStorageKey(null), null)
saveRecentCommandIds(storage, keyA, ['a1', 'a2'])
assertEqual(loadRecentCommandIds(storage, keyA).length, 2)
assertEqual(loadRecentCommandIds(storage, keyB).length, 0)
storage.setItem(keyB!, '{broken')
assertEqual(loadRecentCommandIds(storage, keyB).length, 0)
console.log('[PASS] 3. User-scoped persistence and malformed storage recovery')

console.log('\nAll 3 Global Command Palette unit tests passed!')
