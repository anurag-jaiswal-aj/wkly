import { createClient } from '@supabase/supabase-js'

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
 * Low-level fetch wrapper with an AbortController timeout to prevent hanging sockets
 */
const fetchWithTimeout = (timeoutMs = 15000): typeof fetch => {
  return async (input, init = {}) => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      controller.abort(new Error(`Supabase request timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    if (init.signal) {
      init.signal.addEventListener('abort', () => controller.abort())
    }

    try {
      return await fetch(input, {
        ...init,
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timer)
    }
  }
}

export const supabase = createClient(safeUrl, safeKey, {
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
  }
}
