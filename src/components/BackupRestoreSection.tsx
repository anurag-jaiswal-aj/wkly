import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { useToast } from '@/contexts/ToastContext'
import { Button, Card } from './ui'
import {
  applyPersonalBackup,
  BackupPreview,
  exportPersonalBackup,
  ImportStrategy,
  parseAndValidateBackup,
} from '@/utils/personalBackup'
import { loadKnowledgeHubState } from '@/utils/knowledgeHub'
import {
  mapBackupDataToWorkspaceCategories,
  reconcileBackupWithWorkspaceSync,
} from '@/lib/workspaceBackupSync'

const ConfirmDialog = lazy(() => import('@/components/ConfirmDialog'))

interface BackupRestoreSectionProps {
  userId?: string | null
}

export default function BackupRestoreSection({ userId }: BackupRestoreSectionProps) {
  const toast = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [lastExportMeta, setLastExportMeta] = useState<string | null>(null)
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [parseError, setParseError] = useState<string | null>(null)
  const [strategy, setStrategy] = useState<ImportStrategy>('merge')
  const [confirmCrossAccount, setConfirmCrossAccount] = useState(false)
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false)
  const [importing, setImporting] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')

  useEffect(() => {
    setPreview(null)
    setParseError(null)
    setConfirmCrossAccount(false)
    setShowReplaceConfirm(false)
    setStrategy('merge')
  }, [userId])

  const handleExport = () => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const result = exportPersonalBackup(storage, userId)
    if (!result.ok || !result.backup || !result.filename || !result.counts) {
      const msg = result.error ?? 'Failed to export backup.'
      toast.showError(msg)
      setStatusMessage(msg)
      return
    }

    const blob = new Blob([JSON.stringify(result.backup, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = result.filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    const summary = `Exported ${result.counts.focusHistory} focus sessions, ${result.counts.taskEstimates} estimates, ${result.counts.personalPlans} daily plans, ${result.counts.taskTemplates} templates (${result.backup.exportedAt.slice(0, 10)}).`
    setLastExportMeta(summary)
    setStatusMessage('Personal backup exported.')
    toast.showSuccess('Personal backup downloaded.')
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setParseError(null)
    setPreview(null)
    setConfirmCrossAccount(false)

    try {
      const text = await file.text()
      const parsed = parseAndValidateBackup(text, userId)
      if (!parsed.ok) {
        setParseError(parsed.error)
        setStatusMessage(parsed.error)
        return
      }
      setPreview(parsed.preview)
      setStatusMessage('Backup file validated and ready for preview.')
    } catch {
      const msg = 'Could not read the selected file.'
      setParseError(msg)
      setStatusMessage(msg)
    }
  }

  const executeRestore = async () => {
    if (!preview) return
    setImporting(true)
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const result = applyPersonalBackup(storage, preview.backup, userId, strategy, {
      allowCrossAccount: confirmCrossAccount,
    })
    setShowReplaceConfirm(false)

    if (!result.ok) {
      setImporting(false)
      const msg = result.error ?? 'Restore failed.'
      toast.showError(msg)
      setStatusMessage(msg)
      return
    }

    setStatusMessage('Local restore completed. Synchronizing with server...')
    const workspaceData = mapBackupDataToWorkspaceCategories(preview.backup)
    if (strategy === 'merge' && userId && workspaceData.knowledge_hub !== undefined) {
      workspaceData.knowledge_hub = loadKnowledgeHubState(storage, userId)
    }
    const syncResult = await reconcileBackupWithWorkspaceSync(userId ?? '', workspaceData)
    setImporting(false)

    if (syncResult.failedCategories.length > 0) {
      const msg = 'Local restore completed, but server synchronization failed. Changes remain saved locally.'
      toast.showError(msg)
      setStatusMessage(msg)
    } else if (syncResult.conflicts.length > 0) {
      const msg = 'Local restore completed with sync conflicts requiring attention.'
      toast.showError(msg)
      setStatusMessage(msg)
    } else if (syncResult.skippedTombstones.length > 0) {
      const msg = 'Backup restored and synchronized (deleted server categories were preserved).'
      toast.showSuccess(msg)
      setStatusMessage(msg)
    } else {
      toast.showSuccess(
        strategy === 'replace'
          ? 'Personal data replaced and synchronized.'
          : 'Personal data merged and synchronized.'
      )
      setStatusMessage('Backup restored and synchronized.')
    }

    setPreview(null)
    setConfirmCrossAccount(false)
    setStrategy('merge')
  }

  const handleRestoreClick = () => {
    if (!preview) return
    if (preview.crossAccountMismatch && !confirmCrossAccount) {
      toast.showError('Please confirm cross-account import before restoring.')
      return
    }
    if (strategy === 'replace') {
      setShowReplaceConfirm(true)
      return
    }
    executeRestore()
  }

  return (
    <Card
      as="section"
      padding="none"
      aria-labelledby="backup-restore-heading"
      className="p-4 sm:p-6 space-y-4"
    >
      <div>
        <h2
          id="backup-restore-heading"
          className="text-lg font-semibold tracking-tight text-landing-text-primary"
        >
          Data &amp; Backup
        </h2>
        <p className="text-sm text-landing-text-secondary mt-0.5">
          Export or restore your personal plans, duration estimates, daily capacities, focus history, and calibration settings.
        </p>
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          size="md"
          onClick={handleExport}
        >
          Export Backup
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          tabIndex={-1}
          className="sr-only"
          aria-label="Select backup JSON file"
        />
        <Button
          variant="secondary"
          size="md"
          onClick={() => fileInputRef.current?.click()}
          disabled={importing}
        >
          Restore from File
        </Button>
      </div>

      {lastExportMeta && (
        <p className="text-xs text-landing-text-secondary font-landing-mono tabular-nums">{lastExportMeta}</p>
      )}

      {parseError && (
        <div
          role="alert"
          className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-landing-control p-3"
        >
          {parseError}
        </div>
      )}

      {preview && (
        <Card variant="inset" padding="md" className="space-y-3 text-xs">
          <div className="font-semibold text-landing-text-primary">
            Backup Preview
          </div>
          <div className="grid grid-cols-2 gap-2 text-landing-text-secondary font-landing-mono tabular-nums">
            <span>Exported: {preview.exportedAt.slice(0, 10)}</span>
            <span>Source: {preview.sourceUserId}</span>
            <span>Personal plans: {preview.counts.personalPlans}</span>
            <span>Task estimates: {preview.counts.taskEstimates}</span>
            <span>Daily capacities: {preview.counts.dailyCapacities}</span>
            <span>Focus sessions: {preview.counts.focusHistory}</span>
            <span>Dismissed calibrations: {preview.counts.dismissedCalibrations}</span>
            <span>Task templates: {preview.counts.taskTemplates}</span>
            <span>Time blocks: {preview.counts.timeBlocks}</span>
            <span>
              Projects: {preview.backup.data.projectsAndGoals?.projects.length ?? 0}
            </span>
            <span>
              Goals: {preview.backup.data.projectsAndGoals?.goals.length ?? 0}
            </span>
            <span>
              Habits: {preview.backup.data.habitsAndRoutines?.habits.length ?? 0}
            </span>
            <span>
              Routines: {preview.backup.data.habitsAndRoutines?.routines.length ?? 0}
            </span>
            <span>
              Work preferences: {preview.counts.workPreferences > 0 ? 'Included' : 'None'}
            </span>
            {preview.invalidRecordCount > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                Skipped invalid: {preview.invalidRecordCount}
              </span>
            )}
          </div>

          {preview.crossAccountMismatch && (
            <label className="flex items-start gap-2 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded p-2.5">
              <input
                type="checkbox"
                checked={confirmCrossAccount}
                onChange={(e) => setConfirmCrossAccount(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                This backup was created under a different account ({preview.sourceUserId}). Check to confirm importing into your current account.
              </span>
            </label>
          )}

          <fieldset className="flex flex-wrap items-center gap-4 pt-1">
            <legend className="sr-only">Restore strategy</legend>
            <label className="flex items-center gap-1.5 text-gray-700 dark:text-gray-300">
              <input
                type="radio"
                name="backup-strategy"
                value="merge"
                checked={strategy === 'merge'}
                onChange={() => setStrategy('merge')}
                className="focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              />
              <span>Merge (preserve existing, add missing)</span>
            </label>
            <label className="flex items-center gap-1.5 text-gray-700 dark:text-gray-300">
              <input
                type="radio"
                name="backup-strategy"
                value="replace"
                checked={strategy === 'replace'}
                onChange={() => setStrategy('replace')}
                className="focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
              />
              <span>Replace (overwrite supported categories)</span>
            </label>
          </fieldset>

          <div className="flex items-center gap-2 pt-1">
            <Button
              variant="primary"
              size="xs"
              onClick={handleRestoreClick}
              isLoading={importing}
              disabled={importing || (preview.crossAccountMismatch && !confirmCrossAccount)}
            >
              {importing ? 'Restoring...' : 'Confirm Restore'}
            </Button>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setPreview(null)
                setParseError(null)
                setConfirmCrossAccount(false)
                setStrategy('merge')
              }}
            >
              Cancel
            </Button>
          </div>
        </Card>
      )}

      <Suspense fallback={null}>
        <ConfirmDialog
          isOpen={showReplaceConfirm}
          onClose={() => {
            if (!importing) setShowReplaceConfirm(false)
          }}
          onConfirm={executeRestore}
          title="Replace Personal Data?"
          message="This will overwrite your existing personal plans, task estimates, daily capacities, focus history, calibration dismissals, task templates, and time blocks for this account. Authentication and unrelated settings will be preserved."
          confirmText="Replace Data"
          cancelText="Cancel"
          isLoading={importing}
        />
      </Suspense>
    </Card>
  )
}
