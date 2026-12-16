import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { useToast } from '@/contexts/ToastContext'
import {
  applyPersonalBackup,
  BackupPreview,
  exportPersonalBackup,
  ImportStrategy,
  parseAndValidateBackup,
} from '@/utils/personalBackup'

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

  const executeRestore = () => {
    if (!preview) return
    setImporting(true)
    const storage = typeof window !== 'undefined' ? window.localStorage : null
    const result = applyPersonalBackup(storage, preview.backup, userId, strategy, {
      allowCrossAccount: confirmCrossAccount,
    })
    setImporting(false)
    setShowReplaceConfirm(false)

    if (!result.ok) {
      const msg = result.error ?? 'Restore failed.'
      toast.showError(msg)
      setStatusMessage(msg)
      return
    }

    toast.showSuccess(
      strategy === 'replace'
        ? 'Personal data replaced from backup.'
        : 'Personal data merged from backup.'
    )
    setStatusMessage('Backup restored successfully.')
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
    <section
      aria-labelledby="backup-restore-heading"
      className="bg-white dark:bg-gray-900 rounded-xl p-6 border border-gray-200 dark:border-gray-800 space-y-4"
    >
      <div>
        <h2
          id="backup-restore-heading"
          className="text-lg font-medium text-gray-900 dark:text-white"
        >
          Data &amp; Backup
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Export or restore your personal plans, duration estimates, daily capacities, focus history, and calibration settings.
        </p>
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleExport}
          className="btn-primary text-sm px-4 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
        >
          Export Backup
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          tabIndex={-1}
          className="sr-only"
          aria-label="Select backup JSON file"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={importing}
          className="btn-secondary text-sm px-4 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white disabled:opacity-50"
        >
          Restore from File
        </button>
      </div>

      {lastExportMeta && (
        <p className="text-xs text-gray-600 dark:text-gray-400 tabular-nums">{lastExportMeta}</p>
      )}

      {parseError && (
        <div
          role="alert"
          className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3"
        >
          {parseError}
        </div>
      )}

      {preview && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-4 space-y-3 bg-gray-50 dark:bg-gray-950/50 text-xs">
          <div className="font-medium text-gray-900 dark:text-gray-100">
            Backup Preview
          </div>
          <div className="grid grid-cols-2 gap-2 text-gray-600 dark:text-gray-400 tabular-nums">
            <span>Exported: {preview.exportedAt.slice(0, 10)}</span>
            <span>Source: {preview.sourceUserId}</span>
            <span>Personal plans: {preview.counts.personalPlans}</span>
            <span>Task estimates: {preview.counts.taskEstimates}</span>
            <span>Daily capacities: {preview.counts.dailyCapacities}</span>
            <span>Focus sessions: {preview.counts.focusHistory}</span>
            <span>Dismissed calibrations: {preview.counts.dismissedCalibrations}</span>
            <span>Task templates: {preview.counts.taskTemplates}</span>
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
            <button
              type="button"
              onClick={handleRestoreClick}
              disabled={importing || (preview.crossAccountMismatch && !confirmCrossAccount)}
              className="btn-primary text-xs px-3 py-1.5 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              {importing ? 'Restoring...' : 'Confirm Restore'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPreview(null)
                setParseError(null)
                setConfirmCrossAccount(false)
                setStrategy('merge')
              }}
              className="btn-secondary text-xs px-3 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        <ConfirmDialog
          isOpen={showReplaceConfirm}
          onClose={() => {
            if (!importing) setShowReplaceConfirm(false)
          }}
          onConfirm={executeRestore}
          title="Replace Personal Data?"
          message="This will overwrite your existing personal plans, task estimates, daily capacities, focus history, and calibration dismissals for this account. Authentication and unrelated settings will be preserved."
          confirmText="Replace Data"
          cancelText="Cancel"
          isLoading={importing}
        />
      </Suspense>
    </section>
  )
}
