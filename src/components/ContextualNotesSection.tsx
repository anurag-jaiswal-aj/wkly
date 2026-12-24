import React, { useMemo, useState } from 'react'
import {
  createNote,
  linkNoteToEntity,
  unlinkNoteFromEntity,
  type KnowledgeHubState,
} from '../utils/knowledgeHub'

interface ContextualNotesSectionProps {
  entityType: 'task' | 'project' | 'goal'
  entityId: string
  knowledgeState: KnowledgeHubState
  onChangeKnowledgeState: (next: KnowledgeHubState) => void
  onOpenNote: (noteId: string) => void
}

export const ContextualNotesSection: React.FC<ContextualNotesSectionProps> = ({
  entityType,
  entityId,
  knowledgeState,
  onChangeKnowledgeState,
  onOpenNote,
}) => {
  const [newTitle, setNewTitle] = useState('')

  const linkedNotes = useMemo(() => {
    return knowledgeState.notes.filter((n) => {
      if (entityType === 'task') return n.linkedTaskIds.includes(entityId)
      if (entityType === 'project') return n.linkedProjectIds.includes(entityId)
      return n.linkedGoalIds.includes(entityId)
    })
  }, [knowledgeState.notes, entityType, entityId])

  const unlinkedNotes = useMemo(() => {
    const linkedIds = new Set(linkedNotes.map((n) => n.id))
    return knowledgeState.notes.filter((n) => !n.archived && !linkedIds.has(n.id))
  }, [knowledgeState.notes, linkedNotes])

  const handleCreateLinked = () => {
    if (!newTitle.trim()) return
    const { state: next, note } = createNote(knowledgeState, {
      title: newTitle.trim(),
      linkedTaskIds: entityType === 'task' ? [entityId] : [],
      linkedProjectIds: entityType === 'project' ? [entityId] : [],
      linkedGoalIds: entityType === 'goal' ? [entityId] : [],
    })
    onChangeKnowledgeState(next)
    setNewTitle('')
    onOpenNote(note.id)
  }

  return (
    <div
      className="rounded-lg border border-zinc-200 p-3 space-y-2.5 text-xs dark:border-zinc-800"
      data-testid={`contextual-notes-${entityType}`}
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
          Linked Notes ({linkedNotes.length})
        </span>
      </div>

      {linkedNotes.length > 0 && (
        <ul className="space-y-1">
          {linkedNotes.map((note) => (
            <li
              key={note.id}
              className="flex items-center justify-between gap-2 rounded bg-zinc-50 px-2.5 py-1.5 dark:bg-zinc-900"
            >
              <button
                type="button"
                onClick={() => onOpenNote(note.id)}
                className="truncate text-left font-medium underline"
              >
                {note.title}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeKnowledgeState(unlinkNoteFromEntity(knowledgeState, note.id, entityType, entityId))
                }
                aria-label={`Unlink ${note.title}`}
                className="shrink-0 text-zinc-400 hover:text-red-600"
              >
                Unlink
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-1.5 sm:flex-row">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleCreateLinked()
            }
          }}
          placeholder="New linked note title..."
          aria-label="New linked note title"
          className="flex-1 rounded border border-zinc-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="button"
          onClick={handleCreateLinked}
          disabled={!newTitle.trim()}
          className="rounded bg-zinc-900 px-2.5 py-1 font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
        >
          + Note
        </button>
      </div>

      {unlinkedNotes.length > 0 && (
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) {
              onChangeKnowledgeState(linkNoteToEntity(knowledgeState, e.target.value, entityType, entityId))
            }
          }}
          aria-label="Link existing note"
          className="w-full rounded border border-zinc-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">Link existing note...</option>
          {unlinkedNotes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
