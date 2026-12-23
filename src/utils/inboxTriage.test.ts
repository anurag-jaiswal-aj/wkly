import {
  getInboxTriageStorageKey,
  loadInboxTriageIds,
  markTaskTriaged,
  markTaskUntriaged,
  remapInboxTriageId,
  saveInboxTriageIds,
} from './inboxTriage'

function assertEqual<T>(actual: T, expected: T, message: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(key: string) {
      return map.get(key) ?? null
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null
    },
    removeItem(key: string) {
      map.delete(key)
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
  }
}

console.log('=== Inbox Triage Unit Tests ===')

// 1. User-scoped storage key
assertEqual(getInboxTriageStorageKey('u1'), 'wkly_inbox_triage_v1:u1', 'User key')
assertEqual(getInboxTriageStorageKey(null), 'wkly_inbox_triage_v1:anon', 'Anon key')
console.log('[PASS] 1. User-scoped storage keys')

// 2. Mark untriaged, triaged, and remap offline tempId
let ids = new Set<string>()
ids = markTaskUntriaged(ids, 'temp-1')
ids = markTaskUntriaged(ids, 't2')
assertEqual(ids.has('temp-1'), true, 'Has temp-1')
assertEqual(ids.has('t2'), true, 'Has t2')

ids = remapInboxTriageId(ids, 'temp-1', 'server-1')
assertEqual(ids.has('temp-1'), false, 'Removed temp-1')
assertEqual(ids.has('server-1'), true, 'Added server-1')

ids = markTaskTriaged(ids, 'server-1')
assertEqual(ids.has('server-1'), false, 'Cleared server-1')
console.log('[PASS] 2. Untriaged, triaged, and offline tempId remap transitions')

// 3. Persistence round-trip & malformed recovery
const storage = createMemoryStorage()
const key = getInboxTriageStorageKey('u1')
saveInboxTriageIds(storage, key, ids)
const loaded = loadInboxTriageIds(storage, key)
assertEqual(Array.from(loaded), ['t2'], 'Round-trip')

storage.setItem(key, '{bad json')
assertEqual(Array.from(loadInboxTriageIds(storage, key)), [], 'Malformed JSON')
console.log('[PASS] 3. Persistence round-trip and malformed JSON recovery')
