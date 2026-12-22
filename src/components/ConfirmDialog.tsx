import { motion, AnimatePresence } from 'framer-motion'
import { useRef } from 'react'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { Button } from './ui'

interface ConfirmDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  isLoading?: boolean
}

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isLoading = false,
}: ConfirmDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const handleSafeClose = () => {
    if (!isLoading) onClose()
  }
  useModalFocusTrap(isOpen, dialogRef, handleSafeClose, cancelBtnRef)

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
        onClick={handleSafeClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
      >
        <motion.div
          ref={dialogRef}
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          className="bg-landing-card border border-landing-border-strong rounded-landing-window shadow-landing-elevated max-w-md w-full p-4 sm:p-6"
          onClick={(e) => e.stopPropagation()}
        >
          <h2 id="confirm-dialog-title" className="text-lg font-semibold tracking-tight text-landing-text-primary mb-2">{title}</h2>
          <p id="confirm-dialog-message" className="text-sm text-landing-text-secondary mb-6">
            {message}
          </p>

          <div className="flex gap-3">
            <Button
              ref={cancelBtnRef}
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isLoading}
              className="flex-1 min-h-[40px]"
            >
              {cancelText}
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                onConfirm()
              }}
              isLoading={isLoading}
              className="flex-1 min-h-[40px]"
            >
              {isLoading ? <span className="sr-only">Loading</span> : confirmText}
            </Button>
          </div>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  )
}
