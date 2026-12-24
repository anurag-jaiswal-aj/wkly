import React, { useEffect, useState } from 'react'
import type { Task } from '../types'
import type { Goal, Project } from '../utils/projectsAndGoals'
import { createNote, type KnowledgeHubState, type KnowledgeNote } from '../utils/knowledgeHub'

interface QuickCaptureNoteModalProps {
  isOpen: boolean
  onClose: () => void
  state: KnowledgeHubState
  onChangeState: (next: KnowledgeHubState) => void
  tasks?: Task[]
  projects?: Project[]
  goals?: Goal[]
  defaultTaskId?: string | null
  defaultProjectId?: string | null
  defaultGoalId?: string | null
  onCreated?: (note: KnowledgeNote) => void
}

export const QuickCaptureNoteModal: React.FC<QuickCaptureNoteModalProps> = ({
  isOpen,
  onClose,
  state,
  onChangeState,
  tasks = [],
  projects = [],
  goals = [],
  defaultTaskId = null,
  defaultProjectId = null,
  defaultGoalId = null,
  onCreated,
}) => {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tagsRaw, setTagsRaw] = useState('')
  const [collectionId, setCollectionId] = useState<string>('')
  const [taskId, setTaskId] = useState<string>(defaultTaskId ?? '')
  const [projectId, setProjectId] = useState<string>(defaultProjectId ?? '')
  const [goalId, setGoalId] = useState<string>(defaultGoalId ?? '')

  useEffect(() => {
    if (!isOpen) return
    setTaskId(defaultTaskId ?? '')
    setProjectId(defaultProjectId ?? '')
    setGoalId(defaultGoalId ?? '')
  }, [isOpen, defaultTaskId, defaultProjectId, defaultGoalId])

  useEffect(() => {
    if (!isOpen) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() && !content.trim()) return
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    const { state: next, note } = createNote(state, {
      title: title.trim() || 'Quick Note',
      content,
      collectionId: collectionId || null,
      tags,
      linkedTaskIds: taskId ? [taskId] : [],
      linkedProjectIds: projectId ? [projectId] : [],
      linkedGoalIds: goalId ? [goalId] : [],
    })
    onChangeState(next)
    onCreated?.(note)
    setTitle('')
    setContent('')
    setTagsRaw('')
    setCollectionId('')
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Capture Note"
      data-testid="quick-capture-note-modal"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-2xl space-y-3.5 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Quick Capture Note</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-zinc-200 px-2 py-1 text-xs dark:border-zinc-700"
          >
            Close
          </button>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Note title..."
          aria-label="Quick note title"
          data-testid="quick-capture-title"
          autoFocus
          className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />

        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Capture an idea, decision, or snippet..."
          aria-label="Quick note content"
          data-testid="quick-capture-content"
          rows={4}
          className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />

        <div className="grid gap-2 sm:grid-cols-2 text-xs">
          <input
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="Tags (comma-separated)..."
            aria-label="Quick note tags"
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <select
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
            aria-label="Quick note collection"
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">No collection</option>
            {state.collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-2 sm:grid-cols-3 text-xs">
          <select
            value={taskId}
            onChange={(e) => setTaskId(e.target.value)}
            aria-label="Link to task"
            className="rounded-md border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">Link task...</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label="Link to project"
            className="rounded-md border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">Link project...</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={goalId}
            onChange={(e) => setGoalId(e.target.value)}
            aria-label="Link to goal"
            className="rounded-md border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">Link goal...</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs dark:border-zinc-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid="quick-capture-submit"
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Save Note
          </button>
        </div>
      </form>
    </div>
  )
}
