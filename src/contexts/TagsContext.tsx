import { useEffect, useMemo, useState, ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { Tag } from '@/types'
import { useAuth } from '@/hooks/useAuth'
import {
  DEMO_USER_ID,
  isDemoModeAllowed,
  isDemoUser,
  loadDemoTags,
  loadDemoTasks,
  saveDemoTags,
  saveDemoTasks,
} from '@/lib/demoMode'
import { createTagStore, TagStoreAdapter, TagStoreState } from '@/lib/tagStore'
import { TagsContext, TagsContextValue } from './tagsContextObject'

function createSupabaseTagAdapter(): TagStoreAdapter {
  return {
    fetchTags: async () => {
      const { data, error } = await supabase.from('tags').select('*').order('name')
      return { data: (data as Tag[] | null) ?? null, error }
    },
    createTag: async (name: string, color: string) => {
      const { data, error } = await supabase.rpc('create_tag', {
        p_name: name,
        p_color: color,
      })
      return { data: (data as Tag | null) ?? null, error }
    },
    updateTag: async (id: string, updates: Partial<Tag>) => {
      const { data, error } = await supabase.rpc('update_tag', {
        p_id: id,
        p_name: updates.name ?? null,
        p_color: updates.color ?? null,
      })
      return { data: (data as Tag | null) ?? null, error }
    },
    deleteTag: async (id: string) => {
      const { error } = await supabase.rpc('delete_tag', { p_id: id })
      return { error }
    },
    addTagToTask: async (taskId: string, tagId: string) => {
      const { error } = await supabase.rpc('add_tag_to_task', {
        p_task_id: taskId,
        p_tag_id: tagId,
      })
      return { error }
    },
    removeTagFromTask: async (taskId: string, tagId: string) => {
      const { error } = await supabase.rpc('remove_tag_from_task', {
        p_task_id: taskId,
        p_tag_id: tagId,
      })
      return { error }
    },
    getTaskTags: async (taskId: string) => {
      const { data, error } = await supabase
        .from('task_tags')
        .select('tag_id, tags(*)')
        .eq('task_id', taskId)
      if (error) return { data: null, error }
      const rows = (data as unknown as Array<{ tags?: Tag }>) || []
      return { data: rows.map((r) => r.tags as Tag).filter(Boolean), error: null }
    },
  }
}

function createDemoTagAdapter(): TagStoreAdapter {
  return {
    async fetchTags() {
      return { data: loadDemoTags(), error: null }
    },
    async createTag(name: string, color: string) {
      const newTag: Tag = {
        id: `demo-tag-${Date.now()}`,
        user_id: DEMO_USER_ID,
        name: name.trim(),
        color,
        created_at: new Date().toISOString(),
      }
      saveDemoTags([...loadDemoTags(), newTag])
      return { data: newTag, error: null }
    },
    async updateTag(id: string, updates: Partial<Tag>) {
      const next = loadDemoTags().map((t) => (t.id === id ? { ...t, ...updates } : t))
      saveDemoTags(next)
      const updated = next.find((t) => t.id === id) || null
      return { data: updated, error: null }
    },
    async deleteTag(id: string) {
      saveDemoTags(loadDemoTags().filter((t) => t.id !== id))
      saveDemoTasks(
        loadDemoTasks().map((task) => ({
          ...task,
          tags: (task.tags || []).filter((t) => t.id !== id),
        }))
      )
      return { error: null }
    },
    async addTagToTask(taskId: string, tagId: string) {
      const tag = loadDemoTags().find((t) => t.id === tagId)
      if (!tag) return { error: null }
      saveDemoTasks(
        loadDemoTasks().map((task) =>
          task.id === taskId
            ? {
                ...task,
                tags: (task.tags || []).some((t) => t.id === tagId)
                  ? task.tags
                  : [...(task.tags || []), tag],
              }
            : task
        )
      )
      return { error: null }
    },
    async removeTagFromTask(taskId: string, tagId: string) {
      saveDemoTasks(
        loadDemoTasks().map((task) =>
          task.id === taskId
            ? { ...task, tags: (task.tags || []).filter((t) => t.id !== tagId) }
            : task
        )
      )
      return { error: null }
    },
    async getTaskTags(taskId: string) {
      const task = loadDemoTasks().find((t) => t.id === taskId)
      return { data: task?.tags || [], error: null }
    },
  }
}

export function TagsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const isDemo = isDemoModeAllowed() && isDemoUser(user)
  const store = useMemo(
    () => createTagStore(isDemo ? createDemoTagAdapter() : createSupabaseTagAdapter()),
    [isDemo]
  )
  const [state, setState] = useState<TagStoreState>(() => store.getState())

  useEffect(() => {
    setState(store.getState())
    return store.subscribe(setState)
  }, [store])

  useEffect(() => {
    store.reset()
    if (!user?.id) {
      return
    }
    if (!isDemo && typeof navigator !== 'undefined' && !navigator.onLine) {
      return
    }
    void store.fetchTags()
  }, [user?.id, store, isDemo])

  useEffect(() => {
    if (!user?.id || isDemo) return

    const refreshTags = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      void store.fetchTags()
    }

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        refreshTags()
      }
    }

    window.addEventListener('online', refreshTags)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    const channel =
      typeof supabase.channel === 'function'
        ? supabase
            .channel(`tags-realtime-${user.id}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'tags',
                filter: `user_id=eq.${user.id}`,
              },
              (payload) => {
                if (
                  payload.eventType === 'INSERT' ||
                  payload.eventType === 'UPDATE' ||
                  payload.eventType === 'DELETE'
                ) {
                  store.applyRealtimeTag(
                    payload.eventType,
                    (payload.eventType === 'DELETE' ? payload.old : payload.new) as Partial<Tag>
                  )
                }
              }
            )
            .subscribe()
        : null

    return () => {
      window.removeEventListener('online', refreshTags)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (channel && typeof supabase.removeChannel === 'function') {
        void supabase.removeChannel(channel)
      }
    }
  }, [user?.id, isDemo, store])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined' || !user?.id) return
    const channel = new BroadcastChannel('wkly-tags-sync')
    channel.onmessage = () => {
      void store.fetchTags()
    }
    return () => {
      channel.close()
    }
  }, [user?.id, store])

  const broadcastSync = () => {
    if (typeof BroadcastChannel === 'undefined') return
    try {
      const channel = new BroadcastChannel('wkly-tags-sync')
      channel.postMessage({ type: 'tags-updated' })
      channel.close()
    } catch {
      // Ignore BroadcastChannel errors in restricted environments
    }
  }

  const value = useMemo<TagsContextValue>(
    () => ({
      tags: state.tags,
      loading: state.loading,
      error: state.error,
      createTag: async (name: string, color: string) => {
        const res = await store.createTag(name, color)
        if (!res.error) broadcastSync()
        return res
      },
      updateTag: async (id: string, updates: Partial<Tag>) => {
        const res = await store.updateTag(id, updates)
        if (!res.error) broadcastSync()
        return res
      },
      deleteTag: async (id: string) => {
        const res = await store.deleteTag(id)
        if (!res.error) broadcastSync()
        return res
      },
      addTagToTask: store.addTagToTask,
      removeTagFromTask: store.removeTagFromTask,
      getTaskTags: store.getTaskTags,
      refetch: store.fetchTags,
    }),
    [state, store]
  )

  return <TagsContext.Provider value={value}>{children}</TagsContext.Provider>
}
