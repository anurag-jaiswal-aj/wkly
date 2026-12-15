import { useEffect, useRef, RefObject } from 'react'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Stack of mounted active modal traps so nested dialogs handle Escape/Tab only at the top layer
const activeTrapStack: symbol[] = []

/**
 * Traps keyboard focus inside a modal dialog, moves initial focus in on open,
 * handles Escape to close, and restores focus to the invoking element on close.
 */
export function useModalFocusTrap(
  isOpen: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>
) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!isOpen) return
    const trapId = Symbol('modal-trap')
    activeTrapStack.push(trapId)

    const previousFocus = document.activeElement as HTMLElement | null
    const container = containerRef.current

    if (initialFocusRef?.current) {
      initialFocusRef.current.focus()
    } else if (container) {
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      if (focusables.length > 0) {
        focusables[0].focus()
      } else {
        container.focus()
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Only the topmost active modal handles Escape / Tab
      if (activeTrapStack[activeTrapStack.length - 1] !== trapId) return

      if (e.key === 'Escape') {
        if (e.defaultPrevented) return
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !containerRef.current) return
      const focusables = Array.from(
        containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      )
      if (focusables.length === 0) return

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      const idx = activeTrapStack.lastIndexOf(trapId)
      if (idx !== -1) activeTrapStack.splice(idx, 1)
      if (previousFocus && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) {
        previousFocus.focus()
      }
    }
  }, [isOpen, containerRef, initialFocusRef])
}
