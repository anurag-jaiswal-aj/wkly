import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { DEMO_USER_ID } from '@/lib/demoMode'
import { clearWorkspaceVersionCache, isWorkspaceCategory } from '@/lib/workspaceStateRepo'
import { hydrateUserWorkspace } from '@/lib/workspaceHydration'
import { cancelWorkspaceSync, reconcileRemoteWorkspaceCategory, replayDurableWorkspaceOutbox } from '@/lib/workspaceSyncScheduler'
import { loadKnowledgeHubState } from '@/utils/knowledgeHub'

export function useWorkspaceSyncLifecycle(userId: string | null | undefined, isDemoMode: boolean): void {
  const channelInstanceRef = useRef(0)

  useEffect(() => {
    const uid = userId?.trim()
    if (!uid || isDemoMode || uid === DEMO_USER_ID || typeof window === 'undefined') {
      return
    }

    let cancelled = false
    void replayDurableWorkspaceOutbox(uid, (cat) =>
      cat === 'knowledge_hub' ? loadKnowledgeHubState(window.localStorage, uid) : null
    ).then(() => {
      if (cancelled) return
      return hydrateUserWorkspace(uid, window.localStorage, {
        isCancelled: () => cancelled,
      })
    })

    const channel = supabase
      .channel(`workspace-state-${uid}-${++channelInstanceRef.current}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_workspace_state',
          filter: `user_id=eq.${uid}`,
        },
        (payload) => {
          if (cancelled) return
          const record = (payload.new ?? payload.old) as { category?: unknown; version?: unknown } | undefined
          if (!record || !isWorkspaceCategory(record.category)) return
          const remoteVersion = typeof record.version === 'number' ? record.version : null
          void reconcileRemoteWorkspaceCategory(uid, record.category, remoteVersion)
        }
      )
      .subscribe()

    let reconnectInFlight = false
    const handleOnline = () => {
      if (cancelled || reconnectInFlight) return
      reconnectInFlight = true
      void replayDurableWorkspaceOutbox(uid, (cat) =>
        cat === 'knowledge_hub' ? loadKnowledgeHubState(window.localStorage, uid) : null
      )
        .then(() => {
          if (cancelled) return
          return hydrateUserWorkspace(uid, window.localStorage, {
            isCancelled: () => cancelled,
          })
        })
        .finally(() => {
          reconnectInFlight = false
        })
    }
    window.addEventListener('online', handleOnline)

    return () => {
      cancelled = true
      window.removeEventListener('online', handleOnline)
      void supabase.removeChannel(channel)
      cancelWorkspaceSync(uid)
      clearWorkspaceVersionCache(uid)
    }
  }, [userId, isDemoMode])
}
