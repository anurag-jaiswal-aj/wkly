import { Page } from '@playwright/test'
import { format } from 'date-fns'
import fs from 'fs/promises'
import path from 'path'

export interface InMemTask {
  id: string
  user_id: string
  title: string
  description?: string | null
  date: string
  completed: boolean
  order_index: number
  created_at: string
  reminder_time?: string | null
  reminder_enabled?: boolean
  recurrence?: string | null
  recurrence_parent_id?: string | null
  priority?: string | null
  version?: number
}

export interface InMemTag {
  id: string
  user_id: string
  name: string
  color: string
  created_at: string
}

export interface InMemTaskTag {
  task_id: string
  tag_id: string
}

export interface InMemSubtask {
  id: string
  task_id: string
  user_id?: string
  title: string
  completed: boolean
  order_index: number
  created_at: string
}

export interface HermeticState {
  user: {
    id: string
    aud: string
    role: string
    email: string
    email_confirmed_at: string
    phone: string
    confirmed_at: string
    last_sign_in_at: string
    app_metadata: { provider: string; providers: string[] }
    user_metadata: Record<string, unknown>
    identities: unknown[]
    created_at: string
    updated_at: string
  }
  session: {
    access_token: string
    refresh_token: string
    expires_at: number
    expires_in: number
    token_type: string
    user: HermeticState['user']
  }
  tasks: InMemTask[]
  tags: InMemTag[]
  taskTags: InMemTaskTag[]
  subtasks: InMemSubtask[]
  outboxSeq?: number
}

const pageStateMap = new WeakMap<Page, HermeticState>()

export function getPageState(page: Page): HermeticState | undefined {
  return pageStateMap.get(page)
}

export type UrlCategory = 'loopback' | 'fonts' | 'supabase' | 'blocked'

export interface UrlClassification {
  category: UrlCategory
  reason?: string
}

export interface BlockedRequestRecord {
  url: string
  method: string
  timestamp: number
  reason: string
}

const pageBlockedRequestsMap = new WeakMap<Page, BlockedRequestRecord[]>()

export function getBlockedRequests(page: Page): BlockedRequestRecord[] {
  return pageBlockedRequestsMap.get(page) || []
}

export function clearBlockedRequests(page: Page): void {
  pageBlockedRequestsMap.set(page, [])
}

export function recordBlockedRequest(page: Page, record: BlockedRequestRecord): void {
  const list = pageBlockedRequestsMap.get(page) || []
  list.push(record)
  pageBlockedRequestsMap.set(page, list)
}

/**
 * Classifies a URL requested by the browser or test runner into:
 * - 'loopback': localhost, 127.0.0.1, ::1, or browser local schemes (data, blob, about)
 * - 'fonts': static font CDNs (fonts.googleapis.com, fonts.gstatic.com)
 * - 'supabase': any Supabase host (*.supabase.co or configured VITE_SUPABASE_URL) or Supabase API path (/auth/v1, /rest/v1, /functions/v1, /storage/v1)
 * - 'blocked': any unauthorized remote destination (e.g. evil.com, external analytics)
 */
export function classifyRequestUrl(urlString: string): UrlClassification {
  if (!urlString || typeof urlString !== 'string' || !urlString.trim()) {
    return { category: 'blocked', reason: `Invalid or empty URL: "${urlString}"` }
  }

  const trimmed = urlString.trim()

  // Reject protocol-relative URLs (e.g. //attacker.org/auth/v1/user)
  if (trimmed.startsWith('//')) {
    return { category: 'blocked', reason: `Protocol-relative URL forbidden: "${urlString}"` }
  }

  let parsed: URL
  try {
    parsed = new URL(urlString)
  } catch {
    return { category: 'blocked', reason: `Malformed URL: "${urlString}"` }
  }

  // Allow browser pseudo-protocols
  if (parsed.protocol === 'data:' || parsed.protocol === 'blob:' || parsed.protocol === 'about:') {
    return { category: 'loopback' }
  }

  // Restrict to HTTP and HTTPS protocols (rejects javascript:, file:, ftp:, etc.)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { category: 'blocked', reason: `Unsafe protocol "${parsed.protocol}" in URL: "${urlString}"` }
  }

  const hostname = parsed.hostname.toLowerCase()
  const pathname = parsed.pathname.toLowerCase()

  // 1. Static CDN assets: Google Fonts and font binaries
  if (
    hostname === 'fonts.googleapis.com' ||
    hostname === 'fonts.gstatic.com'
  ) {
    return { category: 'fonts' }
  }

  // 2. Supabase endpoints (Strict: requires BOTH recognized host AND recognized API path)
  const isSupabasePath =
    pathname.startsWith('/auth/v1') ||
    pathname.startsWith('/rest/v1') ||
    pathname.startsWith('/functions/v1') ||
    pathname.startsWith('/storage/v1')

  const envSupabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  let configuredSupabaseHost = ''
  let configuredSupabaseHostname = ''
  if (envSupabaseUrl) {
    try {
      const parsedEnv = new URL(envSupabaseUrl)
      configuredSupabaseHost = parsedEnv.host.toLowerCase()
      configuredSupabaseHostname = parsedEnv.hostname.toLowerCase()
    } catch { /* ignore */ }
  }

  // Recognized Supabase Cloud domain (must be exactly supabase.co or *.supabase.co)
  const isSupabaseCloud = hostname === 'supabase.co' || hostname.endsWith('.supabase.co')

  // Explicitly configured Supabase test environment
  const isConfiguredSupabase = configuredSupabaseHost !== '' && (
    parsed.host.toLowerCase() === configuredSupabaseHost ||
    hostname === configuredSupabaseHostname
  )

  // Local Supabase CLI instance (localhost / 127.0.0.1 on Supabase CLI standard port 54321)
  const isLocalSupabase = (hostname === 'localhost' || hostname === '127.0.0.1') && parsed.port === '54321'

  const isSupabaseHost = isSupabaseCloud || isConfiguredSupabase || isLocalSupabase

  // Strict conjunction: Must be recognized Supabase host AND recognized API path
  if (isSupabaseHost && isSupabasePath) {
    return { category: 'supabase' }
  }

  // 3. Loopback addresses: localhost, 127.0.0.1, ::1, [::1] (for Vite dev server, preview, local app navigation)
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  ) {
    return { category: 'loopback' }
  }

  // 4. Any other remote outbound request is forbidden
  return {
    category: 'blocked',
    reason: `Outbound network call forbidden to remote instance: ${urlString}. Non-local network access is blocked in hermetic test mode.`,
  }
}

/**
 * Browser request enforcement assertion.
 * Verifies that a browser-initiated request URL is permitted.
 * Throws if the request target is an unauthorized remote host.
 */
export function assertSafeBrowserRequest(urlString: string): void {
  const classification = classifyRequestUrl(urlString)
  if (classification.category === 'blocked') {
    throw new Error(classification.reason || `Unauthorized outbound request to ${urlString}`)
  }
}

/**
 * Safety assertion: NEVER make outbound network calls to remote Supabase instances.
 * If any live URL is attempted, it MUST be localhost/127.0.0.1.
 * Fails closed on any invalid, malformed, or remote URL.
 */
export function assertSafeUrl(urlString: string): void {
  if (!urlString || typeof urlString !== 'string' || !urlString.trim()) {
    throw new Error(
      `Safety assertion failed: Invalid URL provided. Expected non-empty URL string, received: "${urlString}".`
    )
  }

  let parsed: URL
  try {
    parsed = new URL(urlString)
  } catch {
    throw new Error(
      `Safety assertion failed: Malformed URL "${urlString}". Live URLs MUST be valid URLs restricted to localhost/127.0.0.1.`
    )
  }

  // Restrict to HTTP and HTTPS protocols (blocks javascript:, file:, data:, blob:, etc.)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Safety assertion failed: Outbound call forbidden with unsafe protocol "${parsed.protocol}" in "${urlString}". Only http: and https: are allowed.`
    )
  }

  // Enforce localhost / loopback restriction
  const hostname = parsed.hostname.toLowerCase()
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
    throw new Error(
      `Outbound network call forbidden to remote instance: ${urlString}. Live URLs MUST be restricted to localhost/127.0.0.1.`
    )
  }
}

const pageInterceptorAttachedMap = new WeakMap<Page, boolean>()

/**
 * Sets up a default hermetic network interceptor for:
 * - auth/v1 endpoints (/user, /token, /session, /recover, /signup, /logout)
 * - rest/v1 endpoints (/tasks, /subtasks, /tags, /task_tags, /rpc/*)
 */
export async function setupHermeticInterceptor(page: Page, state?: HermeticState) {
  if (!pageBlockedRequestsMap.has(page)) {
    pageBlockedRequestsMap.set(page, [])
  }

  if (state) {
    pageStateMap.set(page, state)
  }

  if (pageInterceptorAttachedMap.get(page)) {
    return
  }
  pageInterceptorAttachedMap.set(page, true)

  // Prevent service workers from registering and bypassing Playwright route interception
  await page.addInitScript(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register = () =>
        Promise.reject(new Error('Service workers disabled in hermetic test mode'))
    }
  })

  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = req.url()
    const method = req.method().toUpperCase()

    const classification = classifyRequestUrl(url)

    // Pass localhost / 127.0.0.1 through to Vite dev server / preview
    if (classification.category === 'loopback') {
      return route.continue()
    }

    // Static layout fonts: fulfill locally with hermetic 200 OK stubs to prevent external network calls
    if (classification.category === 'fonts') {
      if (url.includes('fonts.googleapis.com/css')) {
        return route.fulfill({
          status: 200,
          contentType: 'text/css',
          body: '/* Hermetic static font stub */',
        })
      }
      return route.fulfill({
        status: 200,
        contentType: 'font/woff2',
        body: Buffer.from(''),
      })
    }

    // Explicitly abort any other unexpected outbound remote requests and record
    if (classification.category === 'blocked') {
      recordBlockedRequest(page, {
        url,
        method,
        timestamp: Date.now(),
        reason: classification.reason || 'Blocked by hermetic test isolation',
      })
      return route.abort('blockedbyclient')
    }

    // All remaining requests are classification.category === 'supabase'.
    // They are intercepted and fulfilled hermetically below.
    // They are NEVER forwarded outbound to remote instances.
    const currentState = pageStateMap.get(page)

    // Unauthenticated handling when no user session is attached to the page
    if (!currentState || !currentState.user) {
      if (url.includes('/auth/v1/')) {
        if (url.includes('/auth/v1/user')) {
          return route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Unauthorized', code: 401 }),
          })
        }
        if (url.includes('/auth/v1/token') || url.includes('/auth/v1/session')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ user: null, session: null }),
          })
        }
        if (url.includes('/auth/v1/recover')) {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({}),
          })
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ user: null, session: null }),
        })
      }

      if (url.includes('/rest/v1/')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        })
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({}),
      })
    }

    const state = currentState

    // Hermetic Auth routes: /auth/v1/**
    if (url.includes('/auth/v1/')) {
      if (url.includes('/auth/v1/user')) {
        if (method === 'GET') {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(state.user),
          })
        }
        if (method === 'PUT') {
          try {
            const body = req.postDataJSON() || {}
            if (body.email) {
              state.user.email = body.email
              state.session.user.email = body.email
            }
          } catch { /* ignore */ }
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ user: state.user }),
          })
        }
      }

      if (url.includes('/auth/v1/token') || url.includes('/auth/v1/session')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(state.session),
        })
      }

      if (url.includes('/auth/v1/signup')) {
        try {
          const body = req.postDataJSON() || {}
          if (body.email) {
            state.user.email = body.email
            state.session.user.email = body.email
          }
        } catch { /* ignore */ }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ user: state.user, session: state.session }),
        })
      }

      if (url.includes('/auth/v1/recover')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({}),
        })
      }

      if (url.includes('/auth/v1/logout')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({}),
        })
      }

      // Default auth fulfill
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ user: state.user, session: state.session }),
      })
    }

    // Hermetic REST RPC routes: /rest/v1/rpc/*
    if (url.includes('/rest/v1/rpc/')) {
      if (url.includes('/create_task')) {
        const body = req.postDataJSON() || {}
        const pTask = body.p_task || {}
        const pSubtasks = Array.isArray(body.p_subtasks) ? body.p_subtasks : []
        const pTagIds = Array.isArray(body.p_tag_ids) ? body.p_tag_ids : []
        const newId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const nowIso = new Date().toISOString()
        const created: InMemTask = {
          id: newId,
          user_id: state.user.id,
          title: pTask.title || '',
          description: pTask.description ?? null,
          date: pTask.date || format(new Date(), 'yyyy-MM-dd'),
          completed: Boolean(pTask.completed),
          order_index: pTask.order_index ?? 0,
          created_at: nowIso,
          reminder_time: pTask.reminder_time ?? null,
          reminder_enabled: Boolean(pTask.reminder_enabled),
          recurrence: pTask.recurrence ?? null,
          recurrence_parent_id: pTask.recurrence_parent_id ?? null,
          priority: 'priority' in pTask ? (pTask.priority === '' ? null : (pTask.priority ?? null)) : 'medium',
          version: 1,
        }
        state.tasks.push(created)
        state.outboxSeq = (state.outboxSeq ?? 0) + 1
        pSubtasks.forEach((st: { title?: string; completed?: boolean; order_index?: number }, idx: number) => {
          state.subtasks.push({
            id: `subtask-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            task_id: newId,
            user_id: state.user.id,
            title: st.title || '',
            completed: Boolean(st.completed),
            order_index: st.order_index ?? idx,
            created_at: nowIso,
          })
        })
        pTagIds.forEach((tagId: string) => {
          state.taskTags.push({ task_id: newId, tag_id: tagId })
        })
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(created),
        })
      }

      if (url.includes('/get_outbox_sync_state')) {
        const lastSeq = state.outboxSeq ?? 0
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            events: [],
            current_last_seq: lastSeq,
            min_seq: lastSeq > 0 ? 1 : null,
            needs_snapshot_resync: false,
          }),
        })
      }

      if (url.includes('/update_task')) {
        const body = req.postDataJSON() || {}
        const taskId = body.p_id
        const patch = { ...(body.p_patch || {}) }
        if (patch.priority === '') patch.priority = null
        const task = state.tasks.find(t => t.id === taskId)
        if (!task) {
          return route.fulfill({
            status: 404,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Task not found', code: 'PT404' }),
          })
        }
        const expectedVersion = body.p_expected_version
        const currentVersion = task.version ?? 1
        if (typeof expectedVersion === 'number' && expectedVersion !== currentVersion) {
          return route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              message: `Version conflict: expected ${expectedVersion}, actual ${currentVersion}`,
              code: 'PT409',
            }),
          })
        }
        Object.assign(task, patch)
        task.version = currentVersion + 1
        state.outboxSeq = (state.outboxSeq ?? 0) + 1
        if (Array.isArray(body.p_subtasks)) {
          state.subtasks = state.subtasks.filter(st => st.task_id !== taskId)
          const nowIso = new Date().toISOString()
          body.p_subtasks.forEach((st: { title?: string; completed?: boolean; order_index?: number }, idx: number) => {
            state.subtasks.push({
              id: `subtask-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
              task_id: taskId,
              user_id: state.user.id,
              title: st.title || '',
              completed: Boolean(st.completed),
              order_index: st.order_index ?? idx,
              created_at: nowIso,
            })
          })
        }
        if (Array.isArray(body.p_tag_ids)) {
          state.taskTags = state.taskTags.filter(tt => tt.task_id !== taskId)
          body.p_tag_ids.forEach((tagId: string) => {
            state.taskTags.push({ task_id: taskId, tag_id: tagId })
          })
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(task),
        })
      }

      if (url.includes('/delete_task')) {
        const body = req.postDataJSON() || {}
        const taskId = body.p_id
        const task = state.tasks.find(t => t.id === taskId)
        if (!task) {
          return route.fulfill({
            status: 404,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Task not found', code: 'PT404' }),
          })
        }
        if (
          typeof body.p_expected_version === 'number' &&
          body.p_expected_version !== (task.version ?? 1)
        ) {
          return route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({
              message: `Version conflict: expected ${body.p_expected_version}, actual ${task.version ?? 1}`,
              code: 'PT409',
            }),
          })
        }
        state.tasks = state.tasks.filter(t => t.id !== taskId)
        state.subtasks = state.subtasks.filter(st => st.task_id !== taskId)
        state.taskTags = state.taskTags.filter(tt => tt.task_id !== taskId)
        state.outboxSeq = (state.outboxSeq ?? 0) + 1
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(null),
        })
      }

      if (url.includes('/toggle_task_complete')) {
        const body = req.postDataJSON() || {}
        const task = state.tasks.find(t => t.id === body.p_id)
        if (!task) {
          return route.fulfill({
            status: 404,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Task not found', code: 'PT404' }),
          })
        }
        const expectedVersion = body.p_expected_version
        const currentVersion = task.version ?? 1
        if (expectedVersion !== currentVersion) {
          return route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({ message: `Version conflict: expected ${expectedVersion}, actual ${currentVersion}`, code: 'PT409' }),
          })
        }

        const wasCompleted = task.completed
        const nextCompleted = Boolean(body.p_completed)
        task.completed = nextCompleted
        task.version = currentVersion + 1

        const pNextTask = body.p_next_task
        if (nextCompleted && !wasCompleted && pNextTask) {
          const rootParentId = task.recurrence_parent_id || task.id
          const nextDate = pNextTask.date
          const alreadyExists = state.tasks.some(
            t => t.recurrence_parent_id === rootParentId && t.date === nextDate
          )
          if (!alreadyExists) {
            const spawnedId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
            const nowIso = new Date().toISOString()
            const spawnedTask: InMemTask = {
              id: spawnedId,
              user_id: state.user.id,
              title: pNextTask.title || task.title,
              description: pNextTask.description ?? null,
              date: nextDate,
              completed: false,
              order_index: pNextTask.order_index ?? 0,
              created_at: nowIso,
              reminder_time: pNextTask.reminder_time ?? null,
              reminder_enabled: Boolean(task.reminder_enabled),
              recurrence: pNextTask.recurrence ?? task.recurrence ?? null,
              recurrence_parent_id: rootParentId,
              priority: 'priority' in pNextTask
                ? (pNextTask.priority === '' ? null : (pNextTask.priority ?? null))
                : (task.priority ?? null),
              version: 1,
            }
            state.tasks.push(spawnedTask)

            // Clone subtasks (resetting completed = false)
            const sourceSubtasks = state.subtasks.filter(st => st.task_id === task.id)
            sourceSubtasks.forEach((st, idx) => {
              state.subtasks.push({
                id: `subtask-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                task_id: spawnedId,
                user_id: state.user.id,
                title: st.title,
                completed: false,
                order_index: st.order_index,
                created_at: nowIso,
              })
            })

            // Clone task_tags
            const sourceTags = state.taskTags.filter(tt => tt.task_id === task.id)
            sourceTags.forEach(tt => {
              state.taskTags.push({ task_id: spawnedId, tag_id: tt.tag_id })
            })
          }
        }

        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(task),
        })
      }

      if (url.includes('/create_tag')) {
        const body = req.postDataJSON() || {}
        const name = String(body.p_name || '').trim()
        const color = String(body.p_color || '#111827')
        const duplicate = state.tags.some(t => t.name.toLowerCase() === name.toLowerCase())
        if (duplicate) {
          return route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'duplicate key value violates unique constraint', code: '23505' }),
          })
        }
        const created: InMemTag = {
          id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          user_id: state.user.id,
          name,
          color,
          created_at: new Date().toISOString(),
        }
        state.tags.push(created)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(created),
        })
      }

      if (url.includes('/update_tag')) {
        const body = req.postDataJSON() || {}
        const tag = state.tags.find(t => t.id === body.p_id)
        if (!tag) {
          return route.fulfill({
            status: 404,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Tag not found', code: 'PT404' }),
          })
        }
        if (body.p_name !== null && body.p_name !== undefined) {
          const nextName = String(body.p_name).trim()
          const duplicate = state.tags.some(t => t.id !== tag.id && t.name.toLowerCase() === nextName.toLowerCase())
          if (duplicate) {
            return route.fulfill({
              status: 409,
              contentType: 'application/json',
              body: JSON.stringify({ message: 'duplicate key value violates unique constraint', code: '23505' }),
            })
          }
          tag.name = nextName
        }
        if (body.p_color !== null && body.p_color !== undefined) {
          tag.color = String(body.p_color)
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(tag),
        })
      }

      if (url.includes('/delete_tag')) {
        const body = req.postDataJSON() || {}
        const tagId = body.p_id
        state.tags = state.tags.filter(t => t.id !== tagId)
        state.taskTags = state.taskTags.filter(tt => tt.tag_id !== tagId)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(null),
        })
      }

      if (url.includes('/add_tag_to_task')) {
        const body = req.postDataJSON() || {}
        if (!state.taskTags.some(tt => tt.task_id === body.p_task_id && tt.tag_id === body.p_tag_id)) {
          state.taskTags.push({ task_id: body.p_task_id, tag_id: body.p_tag_id })
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(null) })
      }

      if (url.includes('/remove_tag_from_task')) {
        const body = req.postDataJSON() || {}
        state.taskTags = state.taskTags.filter(
          tt => !(tt.task_id === body.p_task_id && tt.tag_id === body.p_tag_id)
        )
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(null) })
      }

      if (url.includes('/reorder_tasks')) {
        // Legacy non-OCC reorder_tasks RPC was revoked in migrations
        if (!url.includes('/reorder_tasks_occ')) {
          return route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({
              message: 'permission denied for function reorder_tasks',
              code: '42501',
            }),
          })
        }
        try {
          const body = req.postDataJSON() || {}
          if (body.p_updates !== undefined && body.p_updates !== null) {
            if (!Array.isArray(body.p_updates)) {
              return route.fulfill({
                status: 400,
                contentType: 'application/json',
                body: JSON.stringify({ message: 'Payload must be a JSON array', code: '22023' }),
              })
            }
            if (body.p_updates.length > 100) {
              return route.fulfill({
                status: 400,
                contentType: 'application/json',
                body: JSON.stringify({ message: 'Reorder batch cannot exceed 100 tasks', code: '22023' }),
              })
            }

            // Check for duplicate task IDs in payload (SQLSTATE 22023)
            const seenIds = new Set<string>()
            for (const update of body.p_updates) {
              if (update.id) {
                if (seenIds.has(update.id)) {
                  return route.fulfill({
                    status: 400,
                    contentType: 'application/json',
                    body: JSON.stringify({ message: `Duplicate task ID detected in reorder payload: ${update.id}`, code: '22023' }),
                  })
                }
                seenIds.add(update.id)
              }
            }

            // Check tenant ownership & task existence (SQLSTATE 42501)
            for (const update of body.p_updates) {
              const task = state.tasks.find(t => t.id === update.id && t.user_id === state.user.id)
              if (!task) {
                return route.fulfill({
                  status: 403,
                  contentType: 'application/json',
                  body: JSON.stringify({ message: 'One or more tasks not found or not owned by authenticated user', code: '42501' }),
                })
              }
            }

            // Check OCC version for reorder_tasks_occ
            for (const update of body.p_updates) {
              const task = state.tasks.find(t => t.id === update.id && t.user_id === state.user.id)
              if (task && typeof update.expected_version === 'number' && (task.version ?? 1) !== update.expected_version) {
                return route.fulfill({
                  status: 409,
                  contentType: 'application/json',
                  body: JSON.stringify({ message: 'Conflict: task was modified elsewhere', code: 'PT409' }),
                })
              }
            }

            // Apply atomic updates
            for (const update of body.p_updates) {
              const task = state.tasks.find(t => t.id === update.id)
              if (task) {
                if (update.date !== undefined) task.date = update.date
                if (update.order_index !== undefined) task.order_index = update.order_index
                if ('reminder_time' in update) task.reminder_time = update.reminder_time ?? null
                task.version = (task.version ?? 1) + 1
              }
            }
            state.outboxSeq = (state.outboxSeq ?? 0) + 1
            state.tasks.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.order_index ?? 0) - (b.order_index ?? 0))
          }
        } catch { /* ignore */ }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({}),
        })
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({}),
      })
    }

    const decodeDirectIlikeNeedle = (raw: string): string => {
      let val = raw.startsWith('ilike.') ? raw.slice(6) : raw
      if (val.startsWith('"') && val.endsWith('"')) {
        val = val.slice(1, -1).replace(/\\(["\\])/g, '$1')
      }
      if (val.startsWith('%')) val = val.slice(1)
      if (val.endsWith('%')) val = val.slice(0, -1)
      return val.replace(/\\([\\_%])/g, '$1').toLowerCase()
    }

    const decodeOrTextNeedle = (orParam: string): string => {
      const quotedMatch = orParam.match(/(?:title|description)\.ilike\."((?:[^"\\]|\\.)*)"/)
      if (quotedMatch) {
        let val = quotedMatch[1].replace(/\\(["\\])/g, '$1')
        if (val.startsWith('%')) val = val.slice(1)
        if (val.endsWith('%')) val = val.slice(0, -1)
        return val.replace(/\\([\\_%])/g, '$1').toLowerCase()
      }
      const unquotedMatch = orParam.match(/ilike\.%?([^%,)]+)%?/)
      return unquotedMatch ? unquotedMatch[1].replace(/\\([\\_%])/g, '$1').toLowerCase() : ''
    }

    const parseInValues = (param: string | null): string[] | null => {
      if (!param || !param.startsWith('in.(') || !param.endsWith(')')) return null
      const inner = param.slice(4, -1)
      if (!inner) return []
      return inner.split(',').map((item) => item.trim().replace(/^"(.*)"$/, '$1'))
    }

    const applyRangeSlice = <T>(rows: T[]): { sliced: T[]; contentRange: string } => {
      const total = rows.length
      const rangeHeader = req.headers()['range']
      if (rangeHeader) {
        const match = rangeHeader.match(/^(\d+)-(\d+)$/)
        if (match) {
          const start = Number(match[1])
          const end = Number(match[2])
          const sliced = rows.slice(start, end + 1)
          const contentRange =
            sliced.length > 0 ? `${start}-${start + sliced.length - 1}/${total}` : `*/${total}`
          return { sliced, contentRange }
        }
      }
      return {
        sliced: rows,
        contentRange: total > 0 ? `0-${total - 1}/${total}` : '*/0',
      }
    }

    // Hermetic REST Tasks routes: /rest/v1/tasks*
    if (url.includes('/rest/v1/tasks')) {
      const isSingle = req.headers()['accept']?.includes('vnd.pgrst.object+json')

      if (method === 'GET') {
        let filtered = [...state.tasks]
        try {
          const urlObj = new URL(url)

          const userIdParam = urlObj.searchParams.get('user_id')
          if (userIdParam && userIdParam.startsWith('eq.')) {
            const uId = userIdParam.slice(3)
            filtered = filtered.filter(t => t.user_id === uId)
          }

          const orParam = urlObj.searchParams.get('or')
          if (orParam) {
            const needle = decodeOrTextNeedle(orParam)
            if (needle) {
              filtered = filtered.filter(t =>
                t.title.toLowerCase().includes(needle) ||
                (t.description && t.description.toLowerCase().includes(needle))
              )
            }
          }

          let gteDate: string | null = null
          let lteDate: string | null = null
          let eqDate: string | null = null
          let ltDate: string | null = null
          for (const d of urlObj.searchParams.getAll('date')) {
            if (d.startsWith('gte.')) gteDate = d.slice(4)
            if (d.startsWith('lte.')) lteDate = d.slice(4)
            if (d.startsWith('eq.')) eqDate = d.slice(3)
            if (d.startsWith('lt.')) ltDate = d.slice(3)
          }
          if (gteDate) filtered = filtered.filter(t => t.date >= gteDate!)
          if (lteDate) filtered = filtered.filter(t => t.date <= lteDate!)
          if (eqDate) filtered = filtered.filter(t => t.date === eqDate!)
          if (ltDate) filtered = filtered.filter(t => t.date < ltDate!)

          const completedParam = urlObj.searchParams.get('completed')
          if (completedParam === 'eq.true') {
            filtered = filtered.filter(t => t.completed === true)
          } else if (completedParam === 'eq.false') {
            filtered = filtered.filter(t => t.completed === false)
          }

          const parentParam = urlObj.searchParams.get('recurrence_parent_id')
          if (parentParam && parentParam.startsWith('eq.')) {
            const parentVal = parentParam.slice(3)
            filtered = filtered.filter(t => t.recurrence_parent_id === parentVal)
          }

          const idParam = urlObj.searchParams.get('id')
          if (idParam && idParam.startsWith('eq.')) {
            const idVal = idParam.slice(3)
            filtered = filtered.filter(t => t.id === idVal)
          } else {
            const inIds = parseInValues(idParam)
            if (inIds !== null) {
              const idSet = new Set(inIds)
              filtered = filtered.filter(t => idSet.has(t.id))
            }
          }
        } catch { /* ignore */ }

        const urlObjForOrder = new URL(url)
        const orderSpec = urlObjForOrder.searchParams.get('order')
        const orderTerms = orderSpec
          ? orderSpec
              .split(',')
              .map(part => {
                const [col, dir] = part.split('.')
                return { col, desc: dir === 'desc' }
              })
              .filter(t => t.col)
          : [
              { col: 'order_index', desc: false },
              { col: 'created_at', desc: false },
              { col: 'id', desc: false },
            ]

        filtered.sort((a, b) => {
          const recA = a as unknown as Record<string, unknown>
          const recB = b as unknown as Record<string, unknown>
          for (const { col, desc } of orderTerms) {
            const va = recA[col]
            const vb = recB[col]
            let cmp = 0
            if (typeof va === 'number' || typeof vb === 'number') {
              cmp = (Number(va) || 0) - (Number(vb) || 0)
            } else {
              cmp = String(va ?? '').localeCompare(String(vb ?? ''))
            }
            if (cmp !== 0) return desc ? -cmp : cmp
          }
          return 0
        })

        const mapped = filtered.map(t => ({
          ...t,
          task_tags: state.taskTags
            .filter(tt => tt.task_id === t.id)
            .map(tt => ({
              tag_id: tt.tag_id,
              tags: state.tags.find(tag => tag.id === tt.tag_id) || null,
            }))
            .filter(tt => tt.tags !== null),
          subtasks: state.subtasks
            .filter(st => st.task_id === t.id)
            .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)),
        }))

        const { sliced, contentRange } = applyRangeSlice(mapped)
        if (isSingle) {
          if (sliced.length !== 1) {
            return route.fulfill({
              status: 406,
              contentType: 'application/json',
              body: JSON.stringify({ message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }),
            })
          }
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: { 'content-range': contentRange },
            body: JSON.stringify(sliced[0]),
          })
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'content-range': contentRange,
          },
          body: JSON.stringify(sliced),
        })
      }

      if (method === 'POST') {
        const body = req.postDataJSON()
        const items = Array.isArray(body) ? body : [body]
        const createdItems: InMemTask[] = []
        for (const item of items) {
          const task: InMemTask = {
            id: item.id || `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            user_id: item.user_id || state.user.id,
            title: item.title || '',
            description: item.description ?? null,
            date: item.date || format(new Date(), 'yyyy-MM-dd'),
            completed: Boolean(item.completed),
            order_index: item.order_index ?? state.tasks.length,
            created_at: item.created_at || new Date().toISOString(),
            reminder_time: item.reminder_time ?? null,
            reminder_enabled: item.reminder_enabled ?? false,
            recurrence: item.recurrence ?? null,
            recurrence_parent_id: item.recurrence_parent_id ?? null,
            priority: item.priority ?? null,
          }
          state.tasks.push(task)
          createdItems.push(task)
        }
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? createdItems[0] : createdItems),
        })
      }

      if (method === 'PATCH') {
        const idMatch = url.match(/[?&]id=eq\.([^&]+)/)
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null
        const body = req.postDataJSON() || {}
        let updatedTask: InMemTask | null = null
        if (targetId) {
          const task = state.tasks.find(t => t.id === targetId)
          if (task) {
            Object.assign(task, body)
            updatedTask = task
          }
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? (updatedTask || {}) : (updatedTask ? [updatedTask] : [])),
        })
      }

      if (method === 'DELETE') {
        const idMatch = url.match(/[?&]id=eq\.([^&]+)/)
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null
        if (targetId) {
          state.tasks = state.tasks.filter(t => t.id !== targetId)
          state.taskTags = state.taskTags.filter(tt => tt.task_id !== targetId)
          state.subtasks = state.subtasks.filter(st => st.task_id !== targetId)
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({}),
        })
      }
    }

    // Hermetic REST Tags routes: /rest/v1/tags*
    if (url.includes('/rest/v1/tags')) {
      const isSingle = req.headers()['accept']?.includes('vnd.pgrst.object+json')

      if (method === 'GET') {
        let filteredTags = [...state.tags]
        try {
          const urlObj = new URL(url)
          const userIdParam = urlObj.searchParams.get('user_id')
          if (userIdParam && userIdParam.startsWith('eq.')) {
            const uId = userIdParam.slice(3)
            filteredTags = filteredTags.filter(tag => tag.user_id === uId)
          }
          const nameParam = urlObj.searchParams.get('name')
          if (nameParam && nameParam.startsWith('ilike.')) {
            const needle = decodeDirectIlikeNeedle(nameParam)
            if (needle) {
              filteredTags = filteredTags.filter(tag => tag.name.toLowerCase().includes(needle))
            }
          }
        } catch { /* ignore */ }
        filteredTags.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
        const { sliced, contentRange } = applyRangeSlice(filteredTags)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'content-range': contentRange },
          body: JSON.stringify(sliced),
        })
      }

      if (method === 'POST') {
        const body = req.postDataJSON()
        const items = Array.isArray(body) ? body : [body]
        const createdTags: InMemTag[] = []
        for (const item of items) {
          const newTag: InMemTag = {
            id: item.id || `tag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            user_id: item.user_id || state.user.id,
            name: item.name || '',
            color: item.color || '#3b82f6',
            created_at: new Date().toISOString(),
          }
          state.tags.push(newTag)
          createdTags.push(newTag)
        }
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? createdTags[0] : createdTags),
        })
      }

      if (method === 'PATCH') {
        const idMatch = url.match(/[?&]id=eq\.([^&]+)/)
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null
        const body = req.postDataJSON() || {}
        let updatedTag: InMemTag | null = null
        if (targetId) {
          const tag = state.tags.find(t => t.id === targetId)
          if (tag) {
            Object.assign(tag, body)
            updatedTag = tag
          }
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(isSingle ? (updatedTag || {}) : (updatedTag ? [updatedTag] : [])),
        })
      }

      if (method === 'DELETE') {
        const idMatch = url.match(/[?&]id=eq\.([^&]+)/)
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null
        if (targetId) {
          state.tags = state.tags.filter(t => t.id !== targetId)
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({}),
        })
      }
    }

    // Hermetic REST TaskTags routes: /rest/v1/task_tags*
    if (url.includes('/rest/v1/task_tags')) {
      if (method === 'GET') {
        let filteredTaskTags = [...state.taskTags]
        try {
          const urlObj = new URL(url)
          const taskIdParam = urlObj.searchParams.get('task_id')
          if (taskIdParam && taskIdParam.startsWith('eq.')) {
            const taskIdVal = taskIdParam.slice(3)
            filteredTaskTags = filteredTaskTags.filter(tt => tt.task_id === taskIdVal)
          }
          const tagIdParam = urlObj.searchParams.get('tag_id')
          if (tagIdParam && tagIdParam.startsWith('eq.')) {
            const tagIdVal = tagIdParam.slice(3)
            filteredTaskTags = filteredTaskTags.filter(tt => tt.tag_id === tagIdVal)
          } else {
            const inTagIds = parseInValues(tagIdParam)
            if (inTagIds !== null) {
              const tagSet = new Set(inTagIds)
              filteredTaskTags = filteredTaskTags.filter(tt => tagSet.has(tt.tag_id))
            }
          }
          const embeddedTagNameParam = urlObj.searchParams.get('tags.name')
          if (embeddedTagNameParam && embeddedTagNameParam.startsWith('ilike.')) {
            const needle = decodeDirectIlikeNeedle(embeddedTagNameParam)
            if (needle) {
              const matchingTagIds = new Set(
                state.tags.filter(t => t.name.toLowerCase().includes(needle)).map(t => t.id)
              )
              filteredTaskTags = filteredTaskTags.filter(tt => matchingTagIds.has(tt.tag_id))
            }
          }
        } catch { /* ignore */ }

        const matches = filteredTaskTags.map(tt => ({
          ...tt,
          tags: state.tags.find(t => t.id === tt.tag_id) || null,
        }))
        const { sliced, contentRange } = applyRangeSlice(matches)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'content-range': contentRange },
          body: JSON.stringify(sliced),
        })
      }

      if (method === 'POST') {
        const body = req.postDataJSON()
        const items = Array.isArray(body) ? body : [body]
        for (const item of items) {
          state.taskTags.push({ task_id: item.task_id, tag_id: item.tag_id })
        }
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(items),
        })
      }

      if (method === 'DELETE') {
        const taskIdMatch = url.match(/[?&]task_id=eq\.([^&]+)/)
        const taskId = taskIdMatch ? decodeURIComponent(taskIdMatch[1]) : null
        if (taskId) {
          state.taskTags = state.taskTags.filter(tt => tt.task_id !== taskId)
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({}),
        })
      }
    }

    // Hermetic REST Subtasks routes: /rest/v1/subtasks*
    if (url.includes('/rest/v1/subtasks')) {
      if (method === 'GET') {
        let results = [...state.subtasks]
        try {
          const urlObj = new URL(url)
          const taskIdParam = urlObj.searchParams.get('task_id')
          if (taskIdParam && taskIdParam.startsWith('eq.')) {
            const taskIdVal = taskIdParam.slice(3)
            results = results.filter(st => st.task_id === taskIdVal)
          }
          const userIdParam = urlObj.searchParams.get('user_id')
          if (userIdParam && userIdParam.startsWith('eq.')) {
            const uId = userIdParam.slice(3)
            results = results.filter(st => {
              if (st.user_id) return st.user_id === uId
              const parentTask = state.tasks.find(t => t.id === st.task_id)
              return parentTask?.user_id === uId
            })
          }
          const titleParam = urlObj.searchParams.get('title')
          if (titleParam && titleParam.startsWith('ilike.')) {
            const needle = decodeDirectIlikeNeedle(titleParam)
            if (needle) {
              results = results.filter(st => st.title.toLowerCase().includes(needle))
            }
          }
        } catch { /* ignore */ }
        results.sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0) || a.id.localeCompare(b.id))
        const { sliced, contentRange } = applyRangeSlice(results)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'content-range': contentRange },
          body: JSON.stringify(sliced),
        })
      }

      if (method === 'POST') {
        const body = req.postDataJSON()
        const items = Array.isArray(body) ? body : [body]
        const created: InMemSubtask[] = []
        for (const item of items) {
          const existing = item.id ? state.subtasks.find(st => st.id === item.id) : null
          if (existing) {
            Object.assign(existing, item)
            created.push(existing)
          } else {
            const newSubtask: InMemSubtask = {
              id: item.id || `subtask-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              task_id: item.task_id,
              user_id: item.user_id || state.user.id,
              title: item.title || '',
              completed: Boolean(item.completed),
              order_index: item.order_index ?? 0,
              created_at: new Date().toISOString(),
            }
            state.subtasks.push(newSubtask)
            created.push(newSubtask)
          }
        }
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(created),
        })
      }

      if (method === 'PATCH') {
        const idMatch = url.match(/[?&]id=eq\.([^&]+)/)
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null
        const body = req.postDataJSON() || {}
        let updated: InMemSubtask | null = null
        if (targetId) {
          const st = state.subtasks.find(s => s.id === targetId)
          if (st) {
            Object.assign(st, body)
            updated = st
          }
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(updated || {}),
        })
      }

      if (method === 'DELETE') {
        const idMatch = url.match(/[?&]id=eq\.([^&]+)/)
        const targetId = idMatch ? decodeURIComponent(idMatch[1]) : null
        if (targetId) {
          state.subtasks = state.subtasks.filter(s => s.id !== targetId)
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({}),
        })
      }
    }

    // Default Supabase route fulfillment
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    })
  })
}

/**
 * Universal hermetic network setup function.
 * Ensures strict network isolation, service-worker rejection, font mocking,
 * and hermetic handling for both authenticated and unauthenticated test contexts.
 */
export async function setupHermeticNetwork(page: Page, state?: HermeticState): Promise<void> {
  await setupHermeticInterceptor(page, state)
}

/**
 * Creates and signs in a test user with complete hermetic isolation.
 * Never makes outbound network calls to remote Supabase instances.
 * Populates modern Supabase v2 tokens in localStorage.
 * Returns credentials synchronously without skipping.
 */
export async function createAndSignInTestUser(
  page: Page,
  options?: { email?: string; userId?: string; initialTasks?: InMemTask[] }
): Promise<{ email: string; password: string; userId: string }> {
  const userId = options?.userId || `e2e-user-${Date.now()}`
  const email = options?.email || `e2e+${Date.now()}@example.com`
  const password = 'Test1234!'

  const exp = Math.floor(Date.now() / 1000) + 86400 * 30
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      email,
      exp,
      role: 'authenticated',
      aud: 'authenticated',
    })
  ).toString('base64url')
  const access_token = `${header}.${payload}.mock-sig`

  const user: HermeticState['user'] = {
    id: userId,
    aud: 'authenticated',
    role: 'authenticated',
    email,
    email_confirmed_at: '2026-01-01T00:00:00Z',
    phone: '',
    confirmed_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-01-01T00:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    identities: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }

  const mockSession: HermeticState['session'] = {
    access_token,
    refresh_token: 'mock-refresh-token',
    expires_at: exp,
    expires_in: 86400 * 30,
    token_type: 'bearer',
    user,
  }

  const state: HermeticState = {
    user,
    session: mockSession,
    tasks: options?.initialTasks ? options.initialTasks.map(t => ({ ...t, user_id: (t.user_id && t.user_id !== 'e2e-user') ? t.user_id : userId })) : [],
    tags: [],
    taskTags: [],
    subtasks: [],
  }
  pageStateMap.set(page, state)

  const envRef = (() => {
    const rawUrl = process.env.VITE_SUPABASE_URL
    if (!rawUrl) return null
    try {
      return new URL(rawUrl).hostname.split('.')[0] || null
    } catch {
      return null
    }
  })()

  // Populate localStorage via page.addInitScript with modern Supabase v2 tokens
  await page.addInitScript(({ session, dynamicRef }) => {
    try {
      const sessionStr = JSON.stringify(session)
      if (dynamicRef) {
        localStorage.setItem(`sb-${dynamicRef}-auth-token`, sessionStr)
      }
      localStorage.setItem('sb-qfntrwggpeptnsxvaoie-auth-token', sessionStr)
      localStorage.setItem('sb-placeholder-auth-token', sessionStr)
      localStorage.setItem('supabase.auth.token', sessionStr)
      localStorage.setItem('sb:token', sessionStr)
      localStorage.setItem('hasSeenOnboarding', 'true')
      localStorage.setItem('wkly_has_seen_onboarding', 'true')
    } catch { /* ignore */ }
  }, { session: mockSession, dynamicRef: envRef })

  // Prevent service workers from registering and bypassing Playwright route interception
  await page.addInitScript(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register = () =>
        Promise.reject(new Error('Service workers disabled in hermetic test mode'))
    }
  })

  // Set up the default hermetic network interceptor
  await setupHermeticInterceptor(page, state)

  // Initial navigation to hydrate the session and user state
  await page.goto('/planner')

  return { email, password, userId }
}

export async function seedTask(
  page: Page,
  userId: string | null,
  title = 'E2E seeded task',
  options?: { date?: string }
): Promise<boolean> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  if (supabaseUrl) {
    assertSafeUrl(supabaseUrl)
  }

  let state = pageStateMap.get(page)
  if (!state) {
    await createAndSignInTestUser(page)
    state = pageStateMap.get(page)
  }

  if (state) {
    const today = options?.date || format(new Date(), 'yyyy-MM-dd')
    const newTask: InMemTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      user_id: userId || state.user.id,
      title,
      description: null,
      date: today,
      completed: false,
      order_index: state.tasks.length,
      created_at: new Date().toISOString(),
    }
    state.tasks.push(newTask)
    return true
  }

  return false
}

export async function createTaskQuickAdd(page: Page, text: string) {
  // Ensure planner is ready with desktop-sized viewport so header quick-add is visible
  try { await page.setViewportSize({ width: 1400, height: 900 }) } catch { /* ignore */ }
  await page.waitForSelector('main[aria-label="Task planner"]', { timeout: 7000 }).catch(() => null)

  // Try multiple quick-add input variants
  const quickSelector = 'input[placeholder*="Type naturally"], input[placeholder*="Quick add"], input[placeholder*="Add a task"], input[aria-label="Quick add"], input[placeholder*="What\'s up"]'
  const headerQuick = await page.waitForSelector('[data-tour="quick-add"] input', { timeout: 1000 }).catch(() => null)
  const quick = headerQuick || await page.waitForSelector(quickSelector, { timeout: 3000 }).catch(() => null)

  if (quick) {
    try {
      await quick.fill(text)
      await quick.press('Enter').catch(() => {})
      await quick.evaluate((el) => el.blur()).catch(() => {})

      // Wait for task card to appear on the planner
      const found = await page.waitForSelector(`[data-tour="task-card"]:has-text("${text}"), [aria-label*="${text}"]`, { timeout: 7000 }).catch(() => null)
      if (found) return true
      return false
    } catch {
      return false
    }
  }

  // Fallback: try visible "Add task" button and modal
  const addButton = page.getByRole('button', { name: /Add task|Add Task/i }).first()
  if ((await addButton.count()) > 0) {
    try {
      await addButton.click()
      const titleInput = await page.waitForSelector('#title, input[placeholder*="Title"], input[placeholder*="Team meeting"], input[placeholder*="Task title"]', { timeout: 5000 }).catch(() => null)
      if (titleInput) {
        await titleInput.fill(text)
        await page.getByRole('button', { name: /Create|Save|Add/i }).last().click().catch(() => {})
        await page.waitForSelector(`text=${text}`, { timeout: 5000 }).catch(() => null)
        return true
      }
    } catch {
      // ignore
    }
  }

  // Keyboard shortcut fallback (Ctrl/Cmd+N)
  try {
    await page.keyboard.press('Control+N').catch(() => {})
    await page.keyboard.press('Meta+N').catch(() => {})
    const modalInput = await page.waitForSelector('#title, input[placeholder*="Team meeting"], input[placeholder*="Title"], input[placeholder*="Task title"]', { timeout: 2000 }).catch(() => null)
    if (modalInput) {
      await modalInput.fill(text).catch(() => {})
      await page.getByRole('button', { name: /Create|Save|Add/i }).last().click().catch(() => {})
      await page.waitForSelector(`text=${text}`, { timeout: 5000 }).catch(() => null)
      return true
    }
  } catch { /* ignore */ }

  return false
}

export async function captureDebug(page: Page, name = 'debug') {
  try {
    const dir = path.join(process.cwd(), 'tests', 'e2e', 'artifacts')
    await fs.mkdir(dir, { recursive: true })
    const ts = Date.now()
    const screenshotPath = path.join(dir, `${name}-${ts}.png`)
    const htmlPath = path.join(dir, `${name}-${ts}.html`)
    try { await page.screenshot({ path: screenshotPath, fullPage: true }) } catch { /* ignore */ }
    try { const html = await page.content(); await fs.writeFile(htmlPath, html) } catch { /* ignore */ }
    return { screenshotPath, htmlPath }
  } catch {
    return null
  }
}

export async function dismissOverlays(page: Page) {
  const closeSelectors = [
    'button:has-text("Skip tour")',
    'button:has-text("Dismiss")',
    'button:has-text("Close")',
    'button:has-text("Got it")',
    'button[aria-label="Close dialog"]',
    '.tour-close',
  ]

  for (const sel of closeSelectors) {
    const el = await page.$(sel)
    if (el) {
      try { await el.click() } catch { /* ignore */ }
    }
  }

  const notif = await page.$('button:has-text("Dismiss notification")')
  if (notif) try { await notif.click() } catch { /* ignore */ }
}
