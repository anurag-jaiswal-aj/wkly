import {
  clearUserLocalData,
  getUserExactLocalStorageKeys,
  getUserLocalStoragePrefixes,
  getUserSessionStorageKeys,
} from './accountCleanup'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`)
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    get length() {
      return map.size
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
    removeItem: (k: string) => {
      map.delete(k)
    },
  }
}

const targetUser = 'user-delete-1'
const otherUser = 'user-keep-2'

const localSeed: Record<string, string> = {
  // Target user exact keys (all 12)
  [`wkly_offline_queue_${targetUser}`]: '[]',
  [`wkly_focus_state_${targetUser}`]: '{}',
  [`wkly_focus_history_${targetUser}`]: '[]',
  [`wkly_outbox_seq_${targetUser}`]: '5',
  [`wkly_onboarding_seen_${targetUser}`]: 'true',
  [`wkly_task_estimates_${targetUser}`]: '{}',
  [`wkly_dismissed_calibrations_${targetUser}`]: '{}',
  [`wkly_task_templates_${targetUser}`]: '{}',
  [`wkly_time_blocks_${targetUser}`]: '{}',
  [`wkly_projects_goals_${targetUser}`]: '{"projects":[{"id":"p1"}]}',
  [`wkly_habits_routines_${targetUser}`]: '{"habits":[{"id":"h1"}]}',
  [`wkly_work_prefs_${targetUser}`]: '{"defaultDurationMinutes":30}',
  [`wkly_recent_commands_${targetUser}`]: '["nav-planner"]',
  [`wkly_inbox_triage_v1:${targetUser}`]: '["t1"]',
  // Target user prefix keys
  [`wkly_personal_plan_${targetUser}_2026-12-20`]: '["t1"]',
  [`wkly_daily_capacity_${targetUser}_2026-12-20`]: '240',
  [`wkly_notified_${targetUser}_t1`]: 'true',
  [`wkly_daily_${targetUser}_2026-12-20`]: '{}',
  // Other user keys (must NOT be removed)
  [`wkly_projects_goals_${otherUser}`]: '{"projects":[{"id":"p2"}]}',
  [`wkly_habits_routines_${otherUser}`]: '{"habits":[{"id":"h2"}]}',
  [`wkly_work_prefs_${otherUser}`]: '{"defaultDurationMinutes":60}',
  [`wkly_recent_commands_${otherUser}`]: '["nav-goals"]',
  [`wkly_inbox_triage_v1:${otherUser}`]: '["t2"]',
  [`wkly_personal_plan_${otherUser}_2026-12-20`]: '["t2"]',
  // Demo & anon & unrelated browser storage (must NOT be removed)
  wkly_demo_tasks: '[]',
  wkly_demo_tags: '[]',
  wkly_demo_session_active: 'true',
  wkly_focus_state_anon: '{}',
  wkly_focus_history_anon: '[]',
  unrelated_app_pref: 'keep-me',
}

const sessionSeed: Record<string, string> = {
  [`wkly_planner_view_${targetUser}`]: 'week',
  [`wkly_planner_date_${targetUser}`]: '2026-12-20',
  [`wkly_planner_view_${otherUser}`]: 'day',
  unrelated_session: 'keep-me',
}

const ls = createMemoryStorage(localSeed)
const ss = createMemoryStorage(sessionSeed)

clearUserLocalData(targetUser, ls, ss)

// 1-4. All target user exact, prefix, and session keys removed
for (const key of getUserExactLocalStorageKeys(targetUser)) {
  assert(ls.getItem(key) === null, `Expected exact key removed: ${key}`)
}
for (const prefix of getUserLocalStoragePrefixes(targetUser)) {
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i)
    assert(!k || !k.startsWith(prefix), `Expected prefix key removed: ${k}`)
  }
}
for (const key of getUserSessionStorageKeys(targetUser)) {
  assert(ss.getItem(key) === null, `Expected session key removed: ${key}`)
}

// 5. Other user keys untouched
assert(ls.getItem(`wkly_projects_goals_${otherUser}`) !== null, 'Other user projects preserved')
assert(ls.getItem(`wkly_habits_routines_${otherUser}`) !== null, 'Other user habits & routines preserved')
assert(ls.getItem(`wkly_work_prefs_${otherUser}`) !== null, 'Other user work prefs preserved')
assert(ls.getItem(`wkly_recent_commands_${otherUser}`) !== null, 'Other user recent commands preserved')
assert(ls.getItem(`wkly_inbox_triage_v1:${otherUser}`) !== null, 'Other user inbox triage preserved')
assert(ls.getItem(`wkly_personal_plan_${otherUser}_2026-12-20`) !== null, 'Other user plan preserved')
assert(ss.getItem(`wkly_planner_view_${otherUser}`) === 'day', 'Other user session view preserved')

// 6. Demo, anon, and unrelated browser storage untouched
assert(ls.getItem('wkly_demo_tasks') === '[]', 'Demo tasks preserved')
assert(ls.getItem('wkly_focus_state_anon') === '{}', 'Anon focus state preserved')
assert(ls.getItem('unrelated_app_pref') === 'keep-me', 'Unrelated localStorage preserved')
assert(ss.getItem('unrelated_session') === 'keep-me', 'Unrelated sessionStorage preserved')

// 7. Missing keys and throwing storage do not throw
const emptyLs = createMemoryStorage()
const emptySs = createMemoryStorage()
clearUserLocalData('nonexistent-user', emptyLs, emptySs)
clearUserLocalData(null, emptyLs, emptySs)
clearUserLocalData(undefined, emptyLs, emptySs)

const throwingStorage = {
  length: 1,
  key: () => {
    throw new Error('SecurityError')
  },
  removeItem: () => {
    throw new Error('SecurityError')
  },
}
clearUserLocalData(targetUser, throwingStorage, throwingStorage)

console.log('[PASS] All 7 account cleanup tests passed!')
