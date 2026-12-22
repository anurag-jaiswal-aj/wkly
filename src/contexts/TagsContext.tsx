import { useCallback, useEffect, useMemo, useRef, useState, ReactNode } from 'react'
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

const TAGS_PAGE_SIZE = 500
const MAX_TAG_PAGES = 10

function createSupabaseTagAdapter(userId?: string | null): TagStoreAdapter {
  return {
    fetchTags: async () => {
      if (!userId) return { data: [], error: null }
      const allTags: Tag[] = []
      for (let page = 0; page < MAX_TAG_PAGES; page++) {
        const from = page * TAGS_PAGE_SIZE
        const to = from + TAGS_PAGE_SIZE - 1
        const { data, error } = await supabase
          .from('tags')
          .select('*')
          .eq('user_id', userId)
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
        if (error) return { data: null, error }
        const batch = (data as Tag[] | null) ?? []
        allTags.push(...batch)
        if (batch.length < TAGS_PAGE_SIZE) break
      }
      return { data: allTags, error: null }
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
        id: `demo-tag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
      if (updated) {
        saveDemoTasks(
          loadDemoTasks().map((task) => ({
            ...task,
            tags: task.tags?.map((t) => (t.id === id ? updated : t)),
          }))
        )
      }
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
  const channelInstanceRef = useRef(0)
  const store = useMemo(
    () =>
      createTagStore(
        isDemo ? createDemoTagAdapter() : createSupabaseTagAdapter(user?.id)
      ),
    [isDemo, user?.id]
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

    return () => {
      window.removeEventListener('online', refreshTags)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [user?.id, isDemo, store])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined' || !user?.id || isDemo) return
    const currentUserId = user.id
    const channel = new BroadcastChannel('wkly-tags-sync')
    channel.onmessage = (event: MessageEvent<{ type?: string; userId?: string | null }>) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      if (event.data?.userId !== currentUserId) return
      void store.fetchTags()
    }
    return () => {
      channel.close()
    }
  }, [user?.id, isDemo, store])

  useEffect(() => {
    if (!user?.id || isDemo) return
    const activeUserId = user.id
    let isMounted = true
    let channel: ReturnType<typeof supabase.channel> | undefined
    let isSubscribing = false
    let hasSubscribedOnce = false

    const setupSubscription = () => {
      if (isSubscribing || channel || !isMounted) return
      isSubscribing = true
      try {
        const createdChannel = supabase
          .channel(`tags-changes-${activeUserId}-${++channelInstanceRef.current}`)
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'tags', filter: `user_id=eq.${activeUserId}` },
            (payload) => {
              if (!isMounted) return
              store.applyRealtimeTag('INSERT', payload.new as Partial<Tag>)
            }
          )
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'tags', filter: `user_id=eq.${activeUserId}` },
            (payload) => {
              if (!isMounted) return
              store.applyRealtimeTag('UPDATE', payload.new as Partial<Tag>)
            }
          )
          .on(
            'postgres_changes',
            { event: 'DELETE', schema: 'public', table: 'tags' },
            (payload) => {
              if (!isMounted) return
              store.applyRealtimeTag('DELETE', payload.old as Partial<Tag>)
            }
          )

        channel = createdChannel
        createdChannel.subscribe((status, err) => {
          if (!isMounted) return
          if (status === 'SUBSCRIBED') {
            if (hasSubscribedOnce) {
              void store.fetchTags()
            }
            hasSubscribedOnce = true
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (channel === createdChannel) {
              channel = undefined
              void supabase.removeChannel(createdChannel)
            }
            if (status !== 'CLOSED' && (typeof navigator === 'undefined' || navigator.onLine)) {
              console.error('Realtime tags subscription error:', status, err)
            }
          }
        })
      } finally {
        isSubscribing = false
      }
    }

    setupSubscription()
    window.addEventListener('online', setupSubscription)
    return () => {
      isMounted = false
      window.removeEventListener('online', setupSubscription)
      if (channel) {
        const ch = channel
        channel = undefined
        void supabase.removeChannel(ch)
      }
    }
  }, [user?.id, isDemo, store])

  const broadcastSync = useCallback(() => {
    if (typeof BroadcastChannel === 'undefined' || !user?.id || isDemo) return
    try {
      const channel = new BroadcastChannel('wkly-tags-sync')
      channel.postMessage({ type: 'tags-updated', userId: user.id })
      channel.close()
    } catch {
      // Ignore BroadcastChannel errors in restricted environments
    }
  }, [user?.id, isDemo])

  const value = useMemo<TagsContextValue>(
    () => ({
      tags: state.tags,
      deletedTagIds: state.deletedTagIds,
      loading: state.loading,
      hasLoaded: state.hasLoaded,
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
    [state, store, broadcastSync]
  )

  return <TagsContext.Provider value={value}>{children}</TagsContext.Provider>
}
