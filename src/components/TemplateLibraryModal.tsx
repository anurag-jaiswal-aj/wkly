import { useRef, useState } from 'react'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import { Tag, Task } from '@/types'
import {
  buildTemplateInstantiationPlan,
  generateTemplateId,
  TaskTemplate,
  TemplateTaskItem,
} from '@/utils/taskTemplates'
import { Button, IconButton } from './ui'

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
  variant?: 'modal' | 'page'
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
  variant = 'modal',
}: TemplateLibraryModalProps) {
  const isPage = variant === 'page'
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  useModalFocusTrap(!isPage, dialogRef, onClose, closeBtnRef)

  const [selectedId, setSelectedId] = useState<string | null>(templates[0]?.id ?? null)
  const [targetDate, setTargetDate] = useState(defaultTargetDate)
  const [editing, setEditing] = useState<TaskTemplate | null>(null)
  const [instantiating, setInstantiating] = useState(false)
  const instantiatingRef = useRef(false)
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
    if (!selectedTemplate || instantiating || instantiatingRef.current) return
    instantiatingRef.current = true
    setInstantiating(true)
    setErrorMsg(null)
    try {
      const res = await onInstantiate(selectedTemplate, targetDate, failedIndices ?? undefined)
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Failed to instantiate template.')
        setFailedIndices(res.failedIndices ?? null)
        return
      }
      setFailedIndices(null)
      onClose()
    } finally {
      instantiatingRef.current = false
      setInstantiating(false)
    }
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
      role={isPage ? undefined : 'dialog'}
      aria-modal={isPage ? undefined : true}
      aria-labelledby="template-library-title"
      onClick={(e) => {
        if (!isPage && e.target === e.currentTarget) {
          onClose()
        }
      }}
      className={
        isPage
          ? 'flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto'
      }
    >
      <div
        className={
          isPage
            ? 'w-full max-w-4xl mx-auto bg-landing-card border border-landing-border-subtle rounded-landing-window overflow-hidden flex flex-col'
            : 'w-full max-w-3xl bg-landing-card border border-landing-border-strong rounded-landing-window shadow-landing-elevated overflow-hidden flex flex-col max-h-[92dvh]'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-4 border-b border-landing-border-subtle">
          <div>
            <h2 id="template-library-title" className="text-lg font-semibold tracking-tight text-landing-text-primary">
              Task Templates
            </h2>
            <p className="text-xs text-landing-text-secondary">
              Saved locally in this browser for your account.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="xs"
              onClick={startNewTemplate}
              className="min-h-[36px] sm:min-h-0"
            >
              + New Template
            </Button>
            {!isPage && (
              <IconButton
                ref={closeBtnRef}
                size="sm"
                onClick={onClose}
                aria-label="Close template library"
                className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  close
                </span>
              </IconButton>
            )}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mx-4 sm:mx-5 mt-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-landing-control p-2.5"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-landing-border-subtle">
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
                        aria-pressed={isSelected}
                        onClick={() => {
                          setEditing(null)
                          setSelectedId(tpl.id)
                          setErrorMsg(null)
                          setFailedIndices(null)
                        }}
                        className={`w-full text-left rounded-landing-control px-3 py-2 border text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white ${
                          isSelected
                            ? 'border-black dark:border-white bg-landing-inset'
                            : 'border-landing-border-subtle hover:bg-landing-inset/70'
                        }`}
                      >
                        <div className="font-medium text-landing-text-primary truncate">
                          {tpl.name}
                        </div>
                        <div className="text-[11px] font-landing-mono text-landing-text-tertiary tabular-nums mt-0.5">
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
                  <label htmlFor="tpl-name" className="block font-medium text-landing-text-primary mb-1">
                    Template Name
                  </label>
                  <input
                    id="tpl-name"
                    type="text"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g., Weekly Planning Routine"
                    className="input-base py-1.5 text-xs"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-landing-text-primary">Tasks</span>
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
                      className="text-xs underline py-1.5 min-h-[32px] sm:min-h-0 text-landing-text-secondary hover:text-landing-text-primary rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                    >
                      + Add task step
                    </button>
                  </div>

                  {editing.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-landing-control border border-landing-border-subtle p-2.5 space-y-2 bg-landing-inset"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => updateItem(idx, { title: e.target.value })}
                          placeholder={`Task ${idx + 1} title`}
                          aria-label={`Task ${idx + 1} title`}
                          className="input-base flex-1 py-1 px-2 text-xs"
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
                            className="min-w-[36px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] inline-flex items-center justify-center rounded-landing-control text-landing-text-muted hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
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
                          className="rounded-landing-control border border-landing-border-default bg-landing-card text-landing-text-primary px-2 py-1 text-xs"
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
                          className="w-24 rounded-landing-control border border-landing-border-default bg-landing-card text-landing-text-primary px-2 py-1 text-xs font-landing-mono tabular-nums"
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
                          className="flex-1 min-w-[140px] rounded-landing-control border border-landing-border-default bg-landing-card text-landing-text-primary px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Button type="submit" variant="primary" size="xs" className="min-h-[36px] sm:min-h-0">
                    Save Template
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    className="min-h-[36px] sm:min-h-0"
                    onClick={() => {
                      setEditing(null)
                      setErrorMsg(null)
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : selectedTemplate ? (
              <div className="space-y-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-landing-text-primary">
                      {selectedTemplate.name}
                    </h3>
                    {selectedTemplate.description && (
                      <p className="text-landing-text-secondary mt-0.5">
                        {selectedTemplate.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <Button
                      variant="secondary"
                      size="xs"
                      className="min-h-[36px] sm:min-h-0"
                      onClick={() => setEditing(selectedTemplate)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      size="xs"
                      className="min-h-[36px] sm:min-h-0"
                      onClick={() => {
                        onDeleteTemplate(selectedTemplate.id)
                        setSelectedId(null)
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                <div>
                  <label htmlFor="tpl-target-date" className="block font-medium text-landing-text-primary mb-1">
                    Target Start Date
                  </label>
                  <input
                    id="tpl-target-date"
                    type="date"
                    value={targetDate}
                    onChange={(e) => {
                      if (e.target.value) setTargetDate(e.target.value)
                    }}
                    className="rounded-landing-control border border-landing-border-default bg-landing-card px-3 py-1.5 text-landing-text-primary text-xs font-landing-mono"
                  />
                </div>

                <div className="space-y-2">
                  <div className="font-medium text-landing-text-primary">
                    Preview ({previewItems.length} {previewItems.length === 1 ? 'task' : 'tasks'})
                  </div>
                  <ul className="space-y-1.5">
                    {previewItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="rounded-landing-control border border-landing-border-subtle p-2.5 bg-landing-inset"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-landing-text-primary">
                            {item.taskPayload.title}
                          </span>
                          <span className="text-[11px] font-landing-mono text-landing-text-tertiary tabular-nums">
                            {item.resolvedDate}
                          </span>
                        </div>
                        {item.subtasksPayload.length > 0 && (
                          <ul className="mt-1 pl-3 space-y-0.5 text-[11px] text-landing-text-secondary">
                            {item.subtasksPayload.map((s, sIdx) => (
                              <li key={sIdx}>• {s.title}</li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  isLoading={instantiating}
                  onClick={handleUseTemplate}
                >
                  {instantiating
                    ? 'Creating tasks...'
                    : failedIndices && failedIndices.length > 0
                    ? `Retry Failed (${failedIndices.length})`
                    : 'Use Template'}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-landing-text-tertiary py-8 text-center">
                Select a template to preview or click &ldquo;+ New Template&rdquo; to create one.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
