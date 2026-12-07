import { useEffect, useRef, useCallback } from 'react'
import type { DragStartEvent, DragEndEvent, DragCancelEvent } from '@dnd-kit/core'
import type { Task } from '@/types'
import { isKeyboardDragEvent } from '@/utils/dndUtils'

/**
 * Safely requests an animation frame with fallback for environments lacking rAF (e.g. Node/SSR/JSDOM).
 */
function safeRequestAnimationFrame(callback: () => void): () => void {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    const handle = window.requestAnimationFrame(callback)
    return () => window.cancelAnimationFrame(handle)
  }
  const timer = setTimeout(callback, 0)
  return () => clearTimeout(timer)
}

/**
 * Focuses the drag handle button corresponding to targetTaskId.
 * Uses unambiguous button[data-task-id="..."] selector, falling back to [data-task-id="..."]
 * and candidate iteration for special characters.
 */
export function restoreFocusToTask(targetTaskId: string): boolean {
  if (typeof document === 'undefined') return false

  const safeId = targetTaskId.replace(/["\\]/g, '\\$&')
  let element: HTMLElement | null = null

  try {
    element = document.querySelector<HTMLElement>(`button[data-task-id="${safeId}"]`)
    if (!element) {
      element = document.querySelector<HTMLElement>(`[data-task-id="${safeId}"]`)
    }
  } catch {
    // If selector parsing throws on unexpected syntax
  }

  if (!element) {
    const candidates = document.querySelectorAll<HTMLElement>('[data-task-id]')
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i].getAttribute('data-task-id') === targetTaskId) {
        element = candidates[i]
        break
      }
    }
  }

  if (element && typeof element.focus === 'function') {
    element.focus()
    return true
  }
  return false
}

export interface UseDndFocusRestoreReturn {
  registerDragStart: (event: DragStartEvent) => void
  registerDragEnd: (event: DragEndEvent, isNoop?: boolean) => void
  registerDragCancel: (event?: DragCancelEvent | null, activeId?: string | null) => void
}

/**
 * Custom React hook for restoring keyboard focus after drag-and-drop operations.
 *
 * Guarantees:
 * 1. Only restores focus if the interaction was initiated via keyboard (via isKeyboardDragEvent).
 *    Never steals or shifts focus during pointer (mouse/touch) interactions.
 * 2. Watches [tasks] to restore focus when React updates the DOM after a task moves between containers.
 * 3. Restores focus immediately via requestAnimationFrame on self-drops, no-ops, or drag cancellations.
 * 4. Uses unambiguous data-task-id selectors with graceful DOM fallback.
 */
export function useDndFocusRestore(tasks: Task[]): UseDndFocusRestoreReturn {
  const isKeyboardDragRef = useRef(false)
  const activeTaskIdRef = useRef<string | null>(null)
  const pendingTaskIdRef = useRef<string | null>(null)

  const scheduleFocus = useCallback((targetTaskId: string) => {
    safeRequestAnimationFrame(() => {
      const focused = restoreFocusToTask(targetTaskId)
      if (!focused) {
        // Retry once in the next frame if element was still mounting
        safeRequestAnimationFrame(() => {
          restoreFocusToTask(targetTaskId)
        })
      }
    })
  }, [])

  // Drag start: Record whether this drag was initiated by keyboard
  const registerDragStart = useCallback((event: DragStartEvent) => {
    const isKeyboard = isKeyboardDragEvent(event)
    isKeyboardDragRef.current = isKeyboard
    activeTaskIdRef.current = event.active ? String(event.active.id) : null
    pendingTaskIdRef.current = null
  }, [])

  // Drag end: handle self-drops/no-ops immediately or defer to useEffect on state change
  const registerDragEnd = useCallback(
    (event: DragEndEvent, isNoop?: boolean) => {
      if (!isKeyboardDragRef.current) {
        pendingTaskIdRef.current = null
        activeTaskIdRef.current = null
        return
      }

      const taskId = String(event.active.id)
      const explicitNoop = isNoop ?? (!event.over || String(event.active.id) === String(event.over.id))

      if (explicitNoop) {
        // Self-drop or no-op: tasks state will not update, restore focus immediately
        pendingTaskIdRef.current = null
        isKeyboardDragRef.current = false
        activeTaskIdRef.current = null
        scheduleFocus(taskId)
        return
      }

      // Inter-container move: wait for tasks state update in useEffect
      pendingTaskIdRef.current = taskId

      // Frame-bound safety defense: if React commit does not update tasks,
      // restore focus deterministically on the next frame boundary without arbitrary timers.
      safeRequestAnimationFrame(() => {
        if (pendingTaskIdRef.current === taskId && isKeyboardDragRef.current) {
          pendingTaskIdRef.current = null
          isKeyboardDragRef.current = false
          activeTaskIdRef.current = null
          scheduleFocus(taskId)
        }
      })
    },
    [scheduleFocus]
  )

  // Drag cancel: Escape or abort, tasks will not change, restore immediately
  const registerDragCancel = useCallback(
    (event?: DragCancelEvent | null, activeId?: string | null) => {
      if (!isKeyboardDragRef.current) {
        pendingTaskIdRef.current = null
        activeTaskIdRef.current = null
        return
      }

      const taskId = activeId || (event?.active ? String(event.active.id) : activeTaskIdRef.current)

      pendingTaskIdRef.current = null
      isKeyboardDragRef.current = false
      activeTaskIdRef.current = null

      if (taskId) {
        scheduleFocus(taskId)
      }
    },
    [scheduleFocus]
  )

  // DOM update listener: restores focus when tasks changes following a cross-container drop
  useEffect(() => {
    if (pendingTaskIdRef.current && isKeyboardDragRef.current) {
      const targetId = pendingTaskIdRef.current
      pendingTaskIdRef.current = null
      isKeyboardDragRef.current = false
      activeTaskIdRef.current = null
      scheduleFocus(targetId)
    }
  }, [tasks, scheduleFocus])

  return {
    registerDragStart,
    registerDragEnd,
    registerDragCancel,
  }
}
