import { useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { IconButton, Kbd } from './ui'

interface KeyboardShortcutsModalProps {
  isOpen: boolean
  onClose: () => void
}

const shortcuts = [
  { keys: ['Ctrl', 'N'], description: 'Create new task' },
  { keys: ['Ctrl', 'K'], description: 'Search tasks' },
  { keys: ['/'], description: 'Focus search' },
  { keys: ['Ctrl', 'F'], description: 'Toggle focus mode' },
  { keys: ['Ctrl', 'S'], description: 'Toggle weekly stats' },
  { keys: ['Ctrl', 'D'], description: 'Toggle dark/light mode' },
  { keys: ['Ctrl', '←'], description: 'Previous period (day / week / month)' },
  { keys: ['Ctrl', '→'], description: 'Next period (day / week / month)' },
  { keys: ['Ctrl', 'T'], description: 'Go to today' },
  { keys: ['Esc'], description: 'Close modal or focus mode' },
  { keys: ['?'], description: 'Show keyboard shortcuts' },
]

export default function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useModalFocusTrap(isOpen, dialogRef, onClose)

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
        onClick={onClose}
      >
        <motion.div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="keyboard-shortcuts-title"
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          className="bg-landing-card border border-landing-border-strong rounded-landing-window shadow-landing-elevated max-w-2xl w-full max-h-[80vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-4 border-b border-landing-border-subtle flex items-center justify-between">
            <h2 id="keyboard-shortcuts-title" className="text-lg font-semibold tracking-tight text-landing-text-primary">Keyboard Shortcuts</h2>
            <IconButton
              size="sm"
              onClick={onClose}
              aria-label="Close keyboard shortcuts"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
            </IconButton>
          </div>

          {/* Content */}
          <div className="p-4 sm:p-6 overflow-y-auto max-h-[calc(80vh-80px)]">
            <div className="space-y-2">
              {shortcuts.map((shortcut, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-3 py-2.5 px-3.5 rounded-landing-control bg-landing-inset border border-landing-border-subtle transition-colors"
                >
                  <span className="text-sm text-landing-text-secondary">
                    {shortcut.description}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {shortcut.keys.map((key, i) => (
                      <span key={i} className="inline-flex items-center gap-1">
                        <Kbd size="md">{key}</Kbd>
                        {i < shortcut.keys.length - 1 && (
                          <span className="text-xs text-landing-text-muted">+</span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 pt-4 border-t border-landing-border-subtle">
              <p className="text-xs text-landing-text-tertiary text-center">
                Tip: Use <Kbd size="sm">Ctrl</Kbd> on Windows/Linux{' '}
                or <Kbd size="sm">Cmd</Kbd> on Mac
              </p>
            </div>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  )
}
