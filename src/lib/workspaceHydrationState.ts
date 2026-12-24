import { useSyncExternalStore } from 'react'
import { DEMO_USER_ID } from './demoMode'

export type WorkspaceHydrationStatus = 'NOT_STARTED' | 'HYDRATING' | 'READY' | 'FAILED'

export interface WorkspaceHydrationSnapshot {
  status: WorkspaceHydrationStatus
  userId: string | null
  error?: string
}

let currentSnapshot: WorkspaceHydrationSnapshot = {
  status: 'NOT_STARTED',
  userId: null,
}

let activeEpoch = 0
const listeners = new Set<() => void>()

function emitChange(): void {
  for (const listener of listeners) {
    listener()
  }
}

export function getWorkspaceHydrationSnapshot(): WorkspaceHydrationSnapshot {
  return currentSnapshot
}

export function subscribeWorkspaceHydration(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function beginWorkspaceHydration(userId: string): number {
  activeEpoch += 1
  currentSnapshot = {
    status: 'HYDRATING',
    userId,
  }
  emitChange()
  return activeEpoch
}

export function completeWorkspaceHydration(userId: string, epoch: number): boolean {
  if (epoch !== activeEpoch || currentSnapshot.userId !== userId) {
    return false
  }
  currentSnapshot = {
    status: 'READY',
    userId,
  }
  emitChange()
  return true
}

export function failWorkspaceHydration(userId: string, epoch: number, error?: string): boolean {
  if (epoch !== activeEpoch || currentSnapshot.userId !== userId) {
    return false
  }
  currentSnapshot = {
    status: 'FAILED',
    userId,
    error,
  }
  emitChange()
  return true
}

export function resetWorkspaceHydration(userId?: string | null): void {
  if (userId !== undefined && currentSnapshot.userId !== userId) {
    return
  }
  activeEpoch += 1
  currentSnapshot = {
    status: 'NOT_STARTED',
    userId: null,
  }
  emitChange()
}

export function isWorkspaceReadyForUser(
  userId: string | undefined | null,
  snapshot: WorkspaceHydrationSnapshot = currentSnapshot
): boolean {
  if (!userId || userId === DEMO_USER_ID) {
    return false
  }
  return snapshot.userId === userId && snapshot.status === 'READY'
}

export function useWorkspaceHydrationStatus(userId: string | undefined | null): boolean {
  const snapshot = useSyncExternalStore(
    subscribeWorkspaceHydration,
    getWorkspaceHydrationSnapshot,
    getWorkspaceHydrationSnapshot
  )
  return isWorkspaceReadyForUser(userId, snapshot)
}
