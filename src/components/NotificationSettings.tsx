import { useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { Badge, Button, Card, IconButton } from './ui'

interface NotificationSettingsProps {
  isOpen: boolean
  onClose: () => void
  permission: NotificationPermission
  onRequestPermission: () => Promise<boolean>
  isSupported: boolean
}

export default function NotificationSettings({
  isOpen,
  onClose,
  permission,
  onRequestPermission,
  isSupported
}: NotificationSettingsProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  useModalFocusTrap(isOpen, dialogRef, onClose, closeBtnRef)

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="notification-settings-title"
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-landing-card border border-landing-border-strong rounded-landing-window shadow-landing-elevated max-w-md w-full p-4 sm:p-6"
        >
          <div className="flex items-center justify-between mb-6">
            <h2 id="notification-settings-title" className="text-lg font-semibold tracking-tight text-landing-text-primary">Notifications</h2>
            <IconButton
              ref={closeBtnRef}
              size="sm"
              onClick={onClose}
              aria-label="Close notification settings"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">close</span>
            </IconButton>
          </div>

          {!isSupported ? (
            <div className="text-center py-8">
              <div className="text-lg font-semibold text-landing-text-primary mb-2">Not Supported</div>
              <p className="text-sm text-landing-text-secondary">
                Your browser doesn't support notifications
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Status */}
              <Card variant="inset" padding="md">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-landing-text-primary">Status</span>
                  <Badge
                    variant={
                      permission === 'granted'
                        ? 'success'
                        : permission === 'denied'
                        ? 'danger'
                        : 'warning'
                    }
                    dot
                  >
                    {permission === 'granted' ? 'Enabled' : permission === 'denied' ? 'Blocked' : 'Not Set'}
                  </Badge>
                </div>
                <p className="text-xs text-landing-text-secondary">
                  {permission === 'granted' 
                    ? 'You will receive notifications for task reminders'
                    : permission === 'denied'
                    ? 'Notifications are blocked. Please enable them in your browser settings.'
                    : 'Click the button below to enable notifications'
                  }
                </p>
              </Card>

              {/* Features */}
              <div>
                <h3 className="text-sm font-medium text-landing-text-primary mb-3">Features</h3>
                <div className="space-y-2">
                  <div className="flex items-start gap-3 text-sm">
                    <span className="text-sm font-medium text-landing-text-muted">-</span>
                    <div>
                      <div className="font-medium text-landing-text-primary">Task Reminders</div>
                      <div className="text-xs text-landing-text-secondary">
                        Get notified at your set reminder times
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 text-sm">
                    <span className="text-sm font-medium text-landing-text-muted">-</span>
                    <div>
                      <div className="font-medium text-landing-text-primary">Daily Summary</div>
                      <div className="text-xs text-landing-text-secondary">
                        Morning reminder of today's tasks (9 AM)
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* How to set reminders */}
              <Card variant="inset" padding="md">
                <h3 className="text-sm font-medium text-landing-text-primary mb-2">How to Set Reminders</h3>
                <ol className="text-xs text-landing-text-secondary space-y-1 list-decimal list-inside">
                  <li>Create or edit a task</li>
                  <li>Enable the "Reminder" toggle</li>
                  <li>Set your preferred time</li>
                  <li>Save the task</li>
                </ol>
              </Card>

              {/* Action Button */}
              {permission !== 'granted' && (
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={async () => {
                    const granted = await onRequestPermission()
                    if (!granted && permission === 'denied') {
                      // Show instructions for enabling in browser settings
                    }
                  }}
                  disabled={permission === 'denied'}
                >
                  {permission === 'denied' ? 'Blocked - Check Browser Settings' : 'Enable Notifications'}
                </Button>
              )}
              
              {/* Test Notification Button */}
              {permission === 'granted' && (
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    try {
                      const testNotification = new Notification('Test Notification', {
                        body: 'Notifications are working! You\'ll receive reminders like this.',
                        icon: '/favicon.svg'
                      })
                      setTimeout(() => testNotification.close(), 5000)
                    } catch {
                      // Browser/WebView disallowed direct Notification constructor
                    }
                  }}
                >
                  Send Test Notification
                </Button>
              )}
            </div>
          )}
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  )
}
