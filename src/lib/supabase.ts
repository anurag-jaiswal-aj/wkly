import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const rawUrl = import.meta.env?.VITE_SUPABASE_URL
const rawKey = import.meta.env?.VITE_SUPABASE_ANON_KEY

/**
 * Validates whether a given URL string is a syntactically valid HTTP/HTTPS URL
 * and not an unconfigured placeholder template value.
 */
export function isValidHttpUrl(urlString: unknown): boolean {
  if (typeof urlString !== 'string') return false
  const trimmed = urlString.trim()
  if (
    !trimmed ||
    trimmed === 'your_supabase_project_url' ||
    trimmed.includes('placeholder')
  ) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Validates whether an anon key is present and not an unconfigured placeholder.
 */
export function isValidAnonKey(keyString: unknown): boolean {
  if (typeof keyString !== 'string') return false
  const trimmed = keyString.trim()
  return (
    trimmed.length > 0 &&
    trimmed !== 'your_supabase_anon_key' &&
    trimmed !== 'placeholder-key'
  )
}

// Check if Supabase is properly configured with valid credentials
export const isSupabaseConfigured = isValidHttpUrl(rawUrl) && isValidAnonKey(rawKey)

// Safe fallback credentials so createClient never throws synchronously at module load time
const safeUrl = isSupabaseConfigured ? (rawUrl as string).trim() : 'https://placeholder.supabase.co'
const safeKey = isSupabaseConfigured ? (rawKey as string).trim() : 'placeholder-anon-key'

/**
 * Derives the exact Supabase localStorage auth token key for the configured URL
 * and removes only that key (plus any PKCE code verifier) without blocking on
 * GoTrueClient's initializePromise.
 */
export function clearLocalSupabaseSession(): void {
  if (typeof window === 'undefined') return
  try {
    const ref = new URL(safeUrl).hostname.split('.')[0]
    const storageKey = `sb-${ref}-auth-token`
    window.localStorage.removeItem(storageKey)
    window.localStorage.removeItem(`${storageKey}-code-verifier`)
  } catch {
    // Ignore storage/URL errors
  }
}

/**
 * Low-level fetch wrapper with an AbortController timeout to prevent hanging sockets
 */
const fetchWithTimeout = (timeoutMs = 15000): typeof fetch => {
  return async (input, init = {}) => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      controller.abort(new Error(`Supabase request timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    const callerSignal = init.signal
    const onCallerAbort = () => {
      controller.abort(callerSignal?.reason)
    }

    if (callerSignal) {
      if (callerSignal.aborted) {
        onCallerAbort()
      } else {
        callerSignal.addEventListener('abort', onCallerAbort, { once: true })
      }
    }

    try {
      return await fetch(input, {
        ...init,
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timer)
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort)
      }
    }
  }
}

export type TypedSupabaseClient = Omit<SupabaseClient, 'rpc'> & {
  rpc: <
    FnName extends keyof Database['public']['Functions'],
    Args extends Database['public']['Functions'][FnName]['Args']
  >(
    fn: FnName,
    args?: Args,
    options?: {
      head?: boolean
      get?: boolean
      count?: 'exact' | 'planned' | 'estimated'
    }
  ) => ReturnType<SupabaseClient['rpc']>
}

export const supabase: TypedSupabaseClient = createClient(safeUrl, safeKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: isSupabaseConfigured,
    detectSessionInUrl: isSupabaseConfigured,
  },
  global: {
    fetch: fetchWithTimeout(15000),
  },
})

export type Database = {
  public: {
    Tables: {
      tasks: {
        Row: {
          id: string
          user_id: string
          title: string
          description: string | null
          date: string
          completed: boolean
          order_index: number
          created_at: string
          reminder_time?: string | null
          reminder_enabled?: boolean
          recurrence?: string | null
          recurrence_parent_id?: string | null
          priority?: string | null
        }
        Insert: {
          id?: string
          user_id?: string
          title: string
          description?: string | null
          date: string
          completed?: boolean
          order_index?: number
          created_at?: string
          reminder_time?: string | null
          reminder_enabled?: boolean
          recurrence?: string | null
          recurrence_parent_id?: string | null
          priority?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          description?: string | null
          date?: string
          completed?: boolean
          order_index?: number
          created_at?: string
          reminder_time?: string | null
          reminder_enabled?: boolean
          recurrence?: string | null
          recurrence_parent_id?: string | null
          priority?: string | null
        }
      }
      subtasks: {
        Row: {
          id: string
          task_id: string
          title: string
          completed: boolean
          order_index: number
          created_at: string
        }
        Insert: {
          id?: string
          task_id: string
          title: string
          completed?: boolean
          order_index?: number
          created_at?: string
        }
        Update: {
          id?: string
          task_id?: string
          title?: string
          completed?: boolean
          order_index?: number
          created_at?: string
        }
      }
      tags: {
        Row: {
          id: string
          user_id: string
          name: string
          color: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string
          name: string
          color?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          color?: string
          created_at?: string
        }
      }
      task_tags: {
        Row: {
          task_id: string
          tag_id: string
        }
        Insert: {
          task_id: string
          tag_id: string
        }
        Update: {
          task_id?: string
          tag_id?: string
        }
      }
    }
    Functions: {
      create_task: {
        Args: {
          p_task: Record<string, unknown>
          p_subtasks?: Array<Record<string, unknown>>
          p_tag_ids?: string[]
        }
        Returns: unknown
      }
      update_task: {
        Args: {
          p_id: string
          p_expected_version: number
          p_patch: Record<string, unknown>
          p_subtasks?: Array<Record<string, unknown>> | null
          p_tag_ids?: string[] | null
        }
        Returns: unknown
      }
      delete_task: {
        Args: {
          p_id: string
          p_expected_version: number
        }
        Returns: void
      }
      toggle_task_complete: {
        Args: {
          p_id: string
          p_expected_version: number
          p_completed: boolean
          p_next_task?: Record<string, unknown> | null
        }
        Returns: unknown
      }
      add_tag_to_task: {
        Args: {
          p_task_id: string
          p_tag_id: string
        }
        Returns: void
      }
      remove_tag_from_task: {
        Args: {
          p_task_id: string
          p_tag_id: string
        }
        Returns: void
      }
      get_outbox_sync_state: {
        Args: { p_after_seq?: number; p_limit?: number }
        Returns: Record<string, unknown>
      }
      reorder_tasks_occ: {
        Args: {
          p_updates: Array<{
            id: string
            date: string
            order_index: number
            expected_version: number
            reminder_time?: string | null
          }>
        }
        Returns: void
      }
      create_tag: {
        Args: {
          p_name: string
          p_color: string
        }
        Returns: unknown
      }
      update_tag: {
        Args: {
          p_id: string
          p_name?: string | null
          p_color?: string | null
        }
        Returns: unknown
      }
      delete_tag: {
        Args: {
          p_id: string
        }
        Returns: void
      }
    }
  }
}

export type NormalizedErrorKind = 'conflict' | 'not_found' | 'auth' | 'validation' | 'network' | 'unknown'

export function normalizeMutationError(error: unknown): { kind: NormalizedErrorKind; code?: string; message: string } {
  if (!error || typeof error !== 'object') {
    return { kind: 'unknown', message: 'An unexpected error occurred.' }
  }
  const err = error as { code?: string; message?: string; status?: number; name?: string }
  if (err.code === 'PT409') {
    return { kind: 'conflict', code: err.code, message: 'This item was modified elsewhere. Please refresh and try again.' }
  }
  if (err.code === 'PT404') {
    return { kind: 'not_found', code: err.code, message: 'This item no longer exists or is inaccessible.' }
  }
  if (err.code === '28000' || err.code === '42501' || err.status === 401 || err.status === 403) {
    return { kind: 'auth', code: err.code, message: 'Authentication or permission error.' }
  }
  if (err.code === '22023' || err.status === 400 || err.status === 422) {
    return { kind: 'validation', code: err.code, message: err.message || 'Invalid input.' }
  }
  if (
    err.status === 502 ||
    err.status === 503 ||
    err.status === 504 ||
    (err.message && /fetch|network|timeout|abort|load failed|econnreset|etimedout/i.test(err.message))
  ) {
    return { kind: 'network', code: err.code, message: 'Network error. Please check your connection.' }
  }
  return { kind: 'unknown', code: err.code, message: err.message || 'An unexpected error occurred.' }
}

export function isOccConflictError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: unknown }).code
  return code === 'PT409'
}
