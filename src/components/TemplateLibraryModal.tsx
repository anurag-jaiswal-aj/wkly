import { useRef, useState } from 'react'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { Tag, Task } from '@/types'
import {
  buildTemplateInstantiationPlan,
  generateTemplateId,
  TaskTemplate,
  TemplateTaskItem,
} from '@/utils/taskTemplates'

interface TemplateLibraryModalProps {
  templates: TaskTemplate[]
  defaultTargetDate: string
  existingTasks: Pick<Task, 'date' | 'order_index'>[]
  availableTags: Tag[]
  onSaveTemplate: (template: TaskTemplate) => void
  onDeleteTemplate: (templateId: string) => void
  onInstantiate: (
    template: TaskTemplate,
    targetDate: string,
    onlyIndices?: number[]
  ) => Promise<{ ok: boolean; error?: string; failedIndices?: number[] }>
  onClose: () => void
}

export default function TemplateLibraryModal({
  templates,
  defaultTargetDate,
  existingTasks,
  availableTags,
  onSaveTemplate,
  onDeleteTemplate,
  onInstantiate,
  onClose,
}: TemplateLibraryModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  useModalFocusTrap(true, dialogRef, onClose, closeBtnRef)

  const [selectedId, setSelectedId] = useState<string | null>(templates[0]?.id ?? null)
  const [targetDate, setTargetDate] = useState(defaultTargetDate)
  const [editing, setEditing] = useState<TaskTemplate | null>(null)
  const [instantiating, setInstantiating] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [failedIndices, setFailedIndices] = useState<number[] | null>(null)

  const selectedTemplate = templates.find((t) => t.id === selectedId) ?? templates[0] ?? null
  const previewItems = selectedTemplate
    ? buildTemplateInstantiationPlan(selectedTemplate, targetDate, existingTasks, availableTags)
    : []

  const startNewTemplate = () => {
    const nowIso = new Date().toISOString()
    setEditing({
      id: generateTemplateId(),
      name: '',
      description: null,
      items: [
        {
          title: '',
          description: null,
          priority: 'medium',
          estimatedMinutes: null,
          tagIds: [],
          subtasks: [],
          order_index: 0,
          dayOffset: 0,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    setErrorMsg(null)
  }

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing) return
    const cleanName = editing.name.trim()
    const validItems = editing.items.filter((it) => it.title.trim().length > 0)
    if (!cleanName || validItems.length === 0) {
      setErrorMsg('Template name and at least one task title are required.')
      return
    }
    const saved: TaskTemplate = {
      ...editing,
      name: cleanName,
      items: validItems.map((it, idx) => ({ ...it, order_index: idx })),
      updatedAt: new Date().toISOString(),
    }
    onSaveTemplate(saved)
    setSelectedId(saved.id)
    setEditing(null)
    setErrorMsg(null)
  }

  const handleUseTemplate = async () => {
    if (!selectedTemplate || instantiating) return
    setInstantiating(true)
    setErrorMsg(null)
    const res = await onInstantiate(selectedTemplate, targetDate, failedIndices ?? undefined)
    setInstantiating(false)
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Failed to instantiate template.')
      setFailedIndices(res.failedIndices ?? null)
      return
    }
    setFailedIndices(null)
    onClose()
  }

  const updateItem = (idx: number, patch: Partial<TemplateTaskItem>) => {
    if (!editing) return
    const next = [...editing.items]
    next[idx] = { ...next[idx], ...patch }
    setEditing({ ...editing, items: next })
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-library-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-800">
          <div>
            <h2 id="template-library-title" className="text-base font-semibold text-gray-900 dark:text-white">
              Task Templates
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Saved locally in this browser for your account.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startNewTemplate}
              className="btn-secondary text-xs px-3 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              + New Template
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close template library"
              className="p-1.5 rounded-lg text-gray-500 hover:text-black dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mx-5 mt-3 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-2.5"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-gray-200 dark:divide-gray-800">
          {/* Left: Template List */}
          <div className="md:col-span-5 p-4 space-y-2 overflow-y-auto">
            {templates.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-6 text-center">
                No templates saved yet. Create one or save an existing task as a template.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {templates.map((tpl) => {
                  const subtaskCount = tpl.items.reduce((s, it) => s + (it.subtasks?.length ?? 0), 0)
                  const isSelected = !editing && selectedTemplate?.id === tpl.id
                  return (
                    <li key={tpl.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(null)
                          setSelectedId(tpl.id)
                          setErrorMsg(null)
                          setFailedIndices(null)
                        }}
                        className={`w-full text-left rounded-lg px-3 py-2 border text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                          isSelected
                            ? 'border-black dark:border-white bg-gray-100 dark:bg-gray-900'
                            : 'border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900/50'
                        }`}
                      >
                        <div className="font-medium text-gray-900 dark:text-gray-100 truncate">
                          {tpl.name}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums mt-0.5">
                          {tpl.items.length} {tpl.items.length === 1 ? 'task' : 'tasks'}
                          {subtaskCount > 0 ? ` · ${subtaskCount} subtasks` : ''}
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* Right: Editor or Preview */}
          <div className="md:col-span-7 p-4 overflow-y-auto">
            {editing ? (
              <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
                <div>
                  <label htmlFor="tpl-name" className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Template Name
                  </label>
                  <input
                    id="tpl-name"
                    type="text"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g., Weekly Planning Routine"
                    className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-1.5 text-gray-900 dark:text-white"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-gray-700 dark:text-gray-300">Tasks</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          items: [
                            ...editing.items,
                            {
                              title: '',
                              description: null,
                              priority: 'medium',
                              estimatedMinutes: null,
                              tagIds: [],
                              subtasks: [],
                              order_index: editing.items.length,
                              dayOffset: 0,
                            },
                          ],
                        })
                      }
                      className="text-xs underline text-gray-600 dark:text-gray-400 hover:text-black dark:hover:text-white"
                    >
                      + Add task step
                    </button>
                  </div>

                  {editing.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-gray-200 dark:border-gray-800 p-2.5 space-y-2 bg-gray-50 dark:bg-gray-900/40"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => updateItem(idx, { title: e.target.value })}
                          placeholder={`Task ${idx + 1} title`}
                          aria-label={`Task ${idx + 1} title`}
                          className="flex-1 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1 text-gray-900 dark:text-white"
                          required
                        />
                        {editing.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                ...editing,
                                items: editing.items.filter((_, i) => i !== idx),
                              })
                            }
                            aria-label={`Remove task ${idx + 1}`}
                            className="text-gray-400 hover:text-red-600 px-1"
                          >
                            ×
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Task ${idx + 1} priority`}
                          value={item.priority ?? 'medium'}
                          onChange={(e) =>
                            updateItem(idx, {
                              priority: e.target.value as 'low' | 'medium' | 'high',
                            })
                          }
                          className="rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          placeholder="Day offset (0)"
                          aria-label={`Task ${idx + 1} day offset`}
                          value={item.dayOffset ?? 0}
                          onChange={(e) =>
                            updateItem(idx, { dayOffset: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-24 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1"
                        />
                        <input
                          type="text"
                          placeholder="Subtasks (comma-separated)"
                          aria-label={`Task ${idx + 1} subtasks`}
                          value={(item.subtasks ?? []).map((s) => s.title).join(', ')}
                          onChange={(e) =>
                            updateItem(idx, {
                              subtasks: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean)
                                .map((title, sIdx) => ({ title, order_index: sIdx })),
                            })
                          }
                          className="flex-1 min-w-[140px] rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button type="submit" className="btn-primary text-xs px-3 py-1.5">
                    Save Template
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(null)
                      setErrorMsg(null)
                    }}
                    className="btn-secondary text-xs px-3 py-1.5"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : selectedTemplate ? (
              <div className="space-y-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                      {selectedTemplate.name}
                    </h3>
                    {selectedTemplate.description && (
                      <p className="text-gray-500 dark:text-gray-400 mt-0.5">
                        {selectedTemplate.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditing(selectedTemplate)}
                      className="btn-secondary text-xs px-2.5 py-1"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteTemplate(selectedTemplate.id)
                        setSelectedId(null)
                      }}
                      className="text-xs px-2.5 py-1 rounded border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="tpl-target-date" className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Target Start Date
                  </label>
                  <input
                    id="tpl-target-date"
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-1.5 text-gray-900 dark:text-white"
                  />
                </div>

                <div className="space-y-2">
                  <div className="font-medium text-gray-700 dark:text-gray-300">
                    Preview ({previewItems.length} {previewItems.length === 1 ? 'task' : 'tasks'})
                  </div>
                  <ul className="space-y-1.5">
                    {previewItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-gray-200 dark:border-gray-800 p-2.5 bg-gray-50 dark:bg-gray-900/40"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-gray-900 dark:text-gray-100">
                            {item.taskPayload.title}
                          </span>
                          <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                            {item.resolvedDate}
                          </span>
                        </div>
                        {item.subtasksPayload.length > 0 && (
                          <ul className="mt-1 pl-3 space-y-0.5 text-[11px] text-gray-600 dark:text-gray-400">
                            {item.subtasksPayload.map((s, sIdx) => (
                              <li key={sIdx}>• {s.title}</li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={instantiating}
                  onClick={handleUseTemplate}
                  className="btn-primary text-xs px-4 py-2 disabled:opacity-50"
                >
                  {instantiating
                    ? 'Creating tasks...'
                    : failedIndices && failedIndices.length > 0
                    ? `Retry Failed (${failedIndices.length})`
                    : 'Use Template'}
                </button>
              </div>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-8 text-center">
                Select a template to preview or click &ldquo;+ New Template&rdquo; to create one.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
