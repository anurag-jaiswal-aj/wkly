import React, { useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import type { Task } from '../types'
import type { Goal, Project } from '../utils/projectsAndGoals'
import {
  createCollection,
  createNote,
  deleteCollectionSafe,
  deleteNote,
  linkNoteToEntity,
  renameCollection,
  searchAndFilterNotes,
  unlinkNoteFromEntity,
  updateNote,
  type KnowledgeHubState,
  type KnowledgeNote,
  type KnowledgeSortBy,
  type KnowledgeViewFilter,
} from '../utils/knowledgeHub'

interface KnowledgeHubViewProps {
  state: KnowledgeHubState
  onChangeState: (next: KnowledgeHubState) => void
  tasks: Task[]
  projects: Project[]
  goals: Goal[]
  initialNoteId?: string | null
  onNavigateTask?: (task: Task) => void
  onNavigateProject?: (projectId: string) => void
  onNavigateGoal?: (goalId: string) => void
  onOpenQuickCapture?: () => void
  onCreateTaskFromNote?: (note: KnowledgeNote) => void
}

function renderSimpleMarkdown(md: string): string {
  const escaped = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

  const lines = escaped.split('\n')
  const out: string[] = []
  let inCode = false

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (!inCode) {
        inCode = true
        out.push('<pre class="my-2 rounded bg-zinc-100 p-3 text-xs font-mono overflow-x-auto dark:bg-zinc-900"><code>')
      } else {
        inCode = false
        out.push('</code></pre>')
      }
      continue
    }
    if (inCode) {
      out.push(`${line}\n`)
      continue
    }

    const html = line
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code class="rounded bg-zinc-100 px-1 py-0.5 text-xs font-mono dark:bg-zinc-800">$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="underline">$1</a>')

    if (/^###\s+/.test(html)) {
      out.push(`<h3 class="mt-3 mb-1 text-base font-semibold">${html.replace(/^###\s+/, '')}</h3>`)
    } else if (/^##\s+/.test(html)) {
      out.push(`<h2 class="mt-4 mb-1.5 text-lg font-semibold">${html.replace(/^##\s+/, '')}</h2>`)
    } else if (/^#\s+/.test(html)) {
      out.push(`<h1 class="mt-4 mb-2 text-xl font-bold">${html.replace(/^#\s+/, '')}</h1>`)
    } else if (/^---+$/.test(html.trim())) {
      out.push('<hr class="my-3 border-zinc-200 dark:border-zinc-800" />')
    } else if (/^&gt;\s+/.test(html)) {
      out.push(`<blockquote class="my-2 border-l-2 border-zinc-300 pl-3 italic text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">${html.replace(/^&gt;\s+/, '')}</blockquote>`)
    } else if (/^- \[x\]\s+/i.test(html)) {
      out.push(`<div class="flex items-center gap-2 text-sm"><input type="checkbox" checked disabled /> <span class="line-through text-zinc-400">${html.replace(/^- \[x\]\s+/i, '')}</span></div>`)
    } else if (/^- \[ \]\s+/.test(html)) {
      out.push(`<div class="flex items-center gap-2 text-sm"><input type="checkbox" disabled /> <span>${html.replace(/^- \[ \]\s+/, '')}</span></div>`)
    } else if (/^[-*]\s+/.test(html)) {
      out.push(`<li class="ml-4 list-disc text-sm">${html.replace(/^[-*]\s+/, '')}</li>`)
    } else if (/^\d+\.\s+/.test(html)) {
      out.push(`<li class="ml-4 list-decimal text-sm">${html.replace(/^\d+\.\s+/, '')}</li>`)
    } else if (html.trim() === '') {
      out.push('<div class="h-2"></div>')
    } else {
      out.push(`<p class="text-sm leading-relaxed">${html}</p>`)
    }
  }
  if (inCode) out.push('</code></pre>')
  return out.join('')
}

export const KnowledgeHubView: React.FC<KnowledgeHubViewProps> = ({
  state,
  onChangeState,
  tasks,
  projects,
  goals,
  initialNoteId = null,
  onNavigateTask,
  onNavigateProject,
  onNavigateGoal,
  onOpenQuickCapture,
  onCreateTaskFromNote,
}) => {
  const [viewFilter, setViewFilter] = useState<KnowledgeViewFilter>('all')
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<KnowledgeSortBy>('updatedAt')
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(initialNoteId)
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftContent, setDraftContent] = useState('')
  const [draftVersion, setDraftVersion] = useState<number>(1)
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'conflict'>('saved')
  const [mobileShowEditor, setMobileShowEditor] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [newCollectionName, setNewCollectionName] = useState('')
  const [renamingCollectionId, setRenamingCollectionId] = useState<string | null>(null)
  const [renamingCollectionName, setRenamingCollectionName] = useState('')
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null)
  const contentRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (initialNoteId) setSelectedNoteId(initialNoteId)
  }, [initialNoteId])

  const filteredNotes = useMemo(
    () =>
      searchAndFilterNotes(state, {
        query: searchQuery,
        view: viewFilter,
        collectionId: selectedCollectionId,
        tag: selectedTag,
        sortBy,
      }),
    [state, searchQuery, viewFilter, selectedCollectionId, selectedTag, sortBy]
  )

  const activeNote: KnowledgeNote | null = useMemo(
    () => state.notes.find((n) => n.id === selectedNoteId) ?? null,
    [state.notes, selectedNoteId]
  )

  const syncedNoteIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (activeNote) {
      syncedNoteIdRef.current = activeNote.id
      setDraftTitle(activeNote.title)
      setDraftContent(activeNote.content)
      setDraftVersion(activeNote.version)
      setSaveStatus('saved')
    } else {
      syncedNoteIdRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNote?.id])

  useEffect(() => {
    if (activeNote && saveStatus !== 'saving' && saveStatus !== 'conflict') {
      setDraftVersion(activeNote.version)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNote?.id, activeNote?.version])

  // Debounced autosave
  useEffect(() => {
    if (!activeNote) return
    if (syncedNoteIdRef.current !== activeNote.id) return
    if (draftTitle === activeNote.title && draftContent === activeNote.content) return
    setSaveStatus('saving')
    const timer = window.setTimeout(() => {
      const res = updateNote(
        state,
        activeNote.id,
        { title: draftTitle.trim() || 'Untitled Note', content: draftContent },
        draftVersion
      )
      if (res.conflict) {
        setSaveStatus('conflict')
      } else {
        onChangeState(res.state)
        setDraftVersion(draftVersion + 1)
        setSaveStatus('saved')
      }
    }, 450)
    return () => window.clearTimeout(timer)
  }, [draftTitle, draftContent, activeNote, draftVersion, state, onChangeState])

  const allTags = useMemo(() => {
    const map = new Map<string, string>()
    for (const n of state.notes) {
      for (const t of n.tags) {
        if (!map.has(t.toLowerCase())) map.set(t.toLowerCase(), t)
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [state.notes])

  const applyNoteUpdate = (patch: Partial<Omit<KnowledgeNote, 'id' | 'createdAt' | 'version'>>) => {
    if (!activeNote) return
    const res = updateNote(state, activeNote.id, {
      title: draftTitle.trim() || 'Untitled Note',
      content: draftContent,
      ...patch,
    })
    onChangeState(res.state)
    setDraftVersion(activeNote.version + 1)
    setSaveStatus('saved')
  }

  const handleCreateNote = () => {
    const { state: next, note } = createNote(state, {
      title: 'Untitled Note',
      collectionId: selectedCollectionId,
    })
    onChangeState(next)
    setSelectedNoteId(note.id)
    setEditorMode('edit')
  }

  const insertFormatting = (prefix: string, suffix = '') => {
    const el = contentRef.current
    if (!el) {
      setDraftContent((prev) => `${prev}${prefix}${suffix}`)
      return
    }
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = draftContent.slice(start, end)
    const next = `${draftContent.slice(0, start)}${prefix}${selected}${suffix}${draftContent.slice(end)}`
    setDraftContent(next)
  }

  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals])

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 md:flex-row" data-testid="knowledge-hub-view">
      {/* Left Sidebar: Views, Collections, Tags */}
      <aside className={`${mobileShowEditor && activeNote ? 'hidden md:block' : 'block'} w-full shrink-0 border-b border-zinc-200 p-4 md:w-60 md:border-b-0 md:border-r dark:border-zinc-800 overflow-y-auto space-y-5`}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold tracking-tight">Knowledge Hub</h2>
          <div className="flex items-center gap-1">
            {onOpenQuickCapture && (
              <button
                type="button"
                onClick={onOpenQuickCapture}
                data-testid="knowledge-quick-capture-btn"
                className="rounded-md border border-zinc-200 px-2 py-1 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Quick
              </button>
            )}
            <button
              type="button"
              onClick={handleCreateNote}
              data-testid="knowledge-new-note-btn"
              className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
            >
              + New Note
            </button>
          </div>
        </div>

        <nav className="space-y-1" aria-label="Knowledge views">
          {([
            { id: 'all', label: 'All Notes' },
            { id: 'recent', label: 'Recent' },
            { id: 'pinned', label: 'Pinned' },
            { id: 'archived', label: 'Archived' },
          ] as Array<{ id: KnowledgeViewFilter; label: string }>).map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                setViewFilter(v.id)
                setSelectedCollectionId(null)
              }}
              className={`w-full rounded-md px-2.5 py-1.5 text-left text-xs font-medium ${
                viewFilter === v.id && !selectedCollectionId
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              {v.label}
            </button>
          ))}
        </nav>

        {/* Collections */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Collections</div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!newCollectionName.trim()) return
              const { state: next } = createCollection(state, newCollectionName)
              onChangeState(next)
              setNewCollectionName('')
            }}
            className="flex gap-1"
          >
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="New collection..."
              aria-label="New collection name"
              className="min-w-0 flex-1 rounded border border-zinc-200 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="submit"
              className="rounded border border-zinc-200 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Add
            </button>
          </form>
          <ul className="space-y-1">
            {state.collections.map((col) => (
              <li key={col.id} className="flex items-center justify-between gap-1">
                {renamingCollectionId === col.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      onChangeState(renameCollection(state, col.id, renamingCollectionName))
                      setRenamingCollectionId(null)
                    }}
                    className="flex flex-1 gap-1"
                  >
                    <input
                      type="text"
                      value={renamingCollectionName}
                      onChange={(e) => setRenamingCollectionName(e.target.value)}
                      className="min-w-0 flex-1 rounded border border-zinc-200 px-1.5 py-0.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <button type="submit" className="text-[11px] underline">Save</button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCollectionId(selectedCollectionId === col.id ? null : col.id)
                        setViewFilter('all')
                      }}
                      className={`min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-xs ${
                        selectedCollectionId === col.id
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                          : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {col.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Rename ${col.name}`}
                      onClick={() => {
                        setRenamingCollectionId(col.id)
                        setRenamingCollectionName(col.name)
                      }}
                      className="px-1 text-[10px] text-zinc-400 hover:text-zinc-700"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${col.name}`}
                      onClick={() => {
                        onChangeState(deleteCollectionSafe(state, col.id))
                        if (selectedCollectionId === col.id) setSelectedCollectionId(null)
                      }}
                      className="px-1 text-[10px] text-zinc-400 hover:text-red-600"
                    >
                      ×
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>

        {/* Tags */}
        {allTags.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Tags</div>
            <div className="flex flex-wrap gap-1">
              {allTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedTag(selectedTag === t ? null : t)}
                  className={`rounded border px-2 py-0.5 text-[11px] ${
                    selectedTag === t
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                      : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  #{t}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Middle Column: Search & Note List */}
      <section className={`${mobileShowEditor && activeNote ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-b border-zinc-200 md:w-72 md:border-b-0 md:border-r dark:border-zinc-800`}>
        <div className="space-y-2 border-b border-zinc-200 p-3 dark:border-zinc-800">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes, tags, collections..."
            aria-label="Search notes"
            data-testid="knowledge-search-input"
            className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          />
          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>{filteredNotes.length} notes</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as KnowledgeSortBy)}
              aria-label="Sort notes"
              className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-900"
            >
              <option value="updatedAt">Recently updated</option>
              <option value="createdAt">Recently created</option>
              <option value="title">Alphabetical</option>
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
          {filteredNotes.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              No notes found. Create a new note or adjust your filters.
            </div>
          ) : (
            filteredNotes.map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => {
                  setSelectedNoteId(note.id)
                  setMobileShowEditor(true)
                }}
                className={`w-full p-3 text-left transition-colors ${
                  selectedNoteId === note.id
                    ? 'bg-zinc-100 dark:bg-zinc-900'
                    : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{note.title}</span>
                  {note.pinned && (
                    <span className="shrink-0 text-[10px] font-semibold uppercase text-zinc-500">Pinned</span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {note.content || 'Empty note'}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-zinc-400">
                  <span>{format(new Date(note.updatedAt), 'MMM d')}</span>
                  {note.tags.slice(0, 2).map((t) => (
                    <span key={t} className="rounded bg-zinc-100 px-1 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      #{t}
                    </span>
                  ))}
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      {/* Right Pane: Editor & Contextual Links */}
      <main className={`${mobileShowEditor && activeNote ? 'flex' : 'hidden md:flex'} flex-1 flex-col overflow-hidden`}>
        {!activeNote ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-sm text-zinc-500">
            <p>Select a note or create a new one to start writing.</p>
          </div>
        ) : (
          <>
            {/* Editor Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <button
                  type="button"
                  onClick={() => setMobileShowEditor(false)}
                  data-testid="knowledge-mobile-back"
                  className="md:hidden rounded border border-zinc-200 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  ← Notes
                </button>
                <span data-testid="knowledge-save-status">
                  {saveStatus === 'saving'
                    ? 'Saving...'
                    : saveStatus === 'conflict'
                      ? 'Conflict detected'
                      : 'Saved'}
                </span>
                {saveStatus === 'conflict' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftTitle(activeNote.title)
                      setDraftContent(activeNote.content)
                      setDraftVersion(activeNote.version)
                      setSaveStatus('saved')
                    }}
                    className="rounded border border-zinc-300 px-2 py-0.5 text-xs font-medium text-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                  >
                    Reload latest
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditorMode(editorMode === 'edit' ? 'preview' : 'edit')}
                  className="rounded border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {editorMode === 'edit' ? 'Preview' : 'Edit'}
                </button>
                <button
                  type="button"
                  onClick={() => applyNoteUpdate({ pinned: !activeNote.pinned })}
                  className="rounded border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {activeNote.pinned ? 'Unpin' : 'Pin'}
                </button>
                <button
                  type="button"
                  onClick={() => applyNoteUpdate({ archived: !activeNote.archived })}
                  className="rounded border border-zinc-200 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {activeNote.archived ? 'Restore' : 'Archive'}
                </button>
                {confirmDeleteNoteId === activeNote.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeState(deleteNote(state, activeNote.id))
                        setSelectedNoteId(null)
                        setConfirmDeleteNoteId(null)
                      }}
                      className="rounded bg-red-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteNoteId(null)}
                      className="rounded border border-zinc-200 px-2 py-1 text-xs dark:border-zinc-700"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteNoteId(activeNote.id)}
                    className="rounded border border-zinc-200 px-2.5 py-1 text-xs text-zinc-500 hover:text-red-600 dark:border-zinc-700"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>

            {/* Editor Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Note title..."
                aria-label="Note title"
                data-testid="knowledge-note-title-input"
                className="w-full border-none bg-transparent text-xl font-bold outline-none placeholder:text-zinc-400"
              />

              {/* Collection & Tags Row */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={activeNote.collectionId ?? ''}
                  onChange={(e) => applyNoteUpdate({ collectionId: e.target.value || null })}
                  aria-label="Note collection"
                  className="rounded border border-zinc-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">No collection</option>
                  {state.collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {activeNote.tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded border border-zinc-200 px-2 py-0.5 dark:border-zinc-700"
                  >
                    #{t}
                    <button
                      type="button"
                      aria-label={`Remove tag ${t}`}
                      onClick={() =>
                        applyNoteUpdate({
                          tags: activeNote.tags.filter((x) => x !== t),
                        })
                      }
                      className="text-zinc-400 hover:text-zinc-700"
                    >
                      ×
                    </button>
                  </span>
                ))}

                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!tagInput.trim()) return
                    applyNoteUpdate({ tags: [...activeNote.tags, tagInput] })
                    setTagInput('')
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    placeholder="Add tag..."
                    aria-label="Add tag"
                    className="w-24 rounded border border-zinc-200 px-2 py-0.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                  />
                </form>
              </div>

              {editorMode === 'edit' ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1 border-y border-zinc-100 py-1.5 dark:border-zinc-800">
                    {[
                      { label: 'H2', prefix: '## ', suffix: '' },
                      { label: 'Bold', prefix: '**', suffix: '**' },
                      { label: 'Italic', prefix: '*', suffix: '*' },
                      { label: 'List', prefix: '- ', suffix: '' },
                      { label: 'Checklist', prefix: '- [ ] ', suffix: '' },
                      { label: 'Quote', prefix: '> ', suffix: '' },
                      { label: 'Code', prefix: '`', suffix: '`' },
                    ].map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => insertFormatting(btn.prefix, btn.suffix)}
                        className="rounded border border-zinc-200 px-2 py-0.5 text-[11px] hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    ref={contentRef}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    placeholder="Write markdown notes..."
                    aria-label="Note content"
                    data-testid="knowledge-note-content-input"
                    rows={12}
                    className="w-full resize-y rounded-lg border border-zinc-200 bg-white p-3 text-sm leading-relaxed outline-none focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900"
                  />
                </div>
              ) : (
                <div
                  className="prose prose-sm max-w-none rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
                  dangerouslySetInnerHTML={{ __html: renderSimpleMarkdown(draftContent) }}
                />
              )}

              {/* Contextual Links */}
              <div className="rounded-lg border border-zinc-200 p-4 space-y-3 dark:border-zinc-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Linked Work
                </h3>

                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  {/* Tasks */}
                  <div className="space-y-1.5">
                    <div className="font-medium">Tasks</div>
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          onChangeState(linkNoteToEntity(state, activeNote.id, 'task', e.target.value))
                        }
                      }}
                      aria-label="Link task"
                      className="w-full rounded border border-zinc-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="">+ Link task...</option>
                      {tasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                    {onCreateTaskFromNote && (
                      <button
                        type="button"
                        onClick={() => onCreateTaskFromNote(activeNote)}
                        data-testid="knowledge-create-task-btn"
                        className="w-full rounded border border-zinc-200 px-2 py-1 text-left text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        + Create Task from Note
                      </button>
                    )}
                    {activeNote.linkedTaskIds.map((tid) => {
                      const t = taskMap.get(tid)
                      return (
                        <div key={tid} className="flex items-center justify-between gap-1 rounded bg-zinc-50 px-2 py-1 dark:bg-zinc-900">
                          <button
                            type="button"
                            onClick={() => t && onNavigateTask?.(t)}
                            className="truncate text-left underline"
                          >
                            {t ? t.title : 'Unavailable task'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeState(unlinkNoteFromEntity(state, activeNote.id, 'task', tid))}
                            className="text-zinc-400 hover:text-red-600"
                          >
                            ×
                          </button>
                        </div>
                      )
                    })}
                  </div>

                  {/* Projects */}
                  <div className="space-y-1.5">
                    <div className="font-medium">Projects</div>
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          onChangeState(linkNoteToEntity(state, activeNote.id, 'project', e.target.value))
                        }
                      }}
                      aria-label="Link project"
                      className="w-full rounded border border-zinc-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="">+ Link project...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    {onCreateTaskFromNote && (
                      <button
                        type="button"
                        onClick={() => onCreateTaskFromNote(activeNote)}
                        data-testid="knowledge-create-task-btn"
                        className="w-full rounded border border-zinc-200 px-2 py-1 text-left text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        + Create Task from Note
                      </button>
                    )}
                    {activeNote.linkedProjectIds.map((pid) => {
                      const p = projectMap.get(pid)
                      return (
                        <div key={pid} className="flex items-center justify-between gap-1 rounded bg-zinc-50 px-2 py-1 dark:bg-zinc-900">
                          <button
                            type="button"
                            onClick={() => p && onNavigateProject?.(p.id)}
                            className="truncate text-left underline"
                          >
                            {p ? p.name : 'Archived/deleted project'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeState(unlinkNoteFromEntity(state, activeNote.id, 'project', pid))}
                            className="text-zinc-400 hover:text-red-600"
                          >
                            ×
                          </button>
                        </div>
                      )
                    })}
                  </div>

                  {/* Goals */}
                  <div className="space-y-1.5">
                    <div className="font-medium">Goals</div>
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          onChangeState(linkNoteToEntity(state, activeNote.id, 'goal', e.target.value))
                        }
                      }}
                      aria-label="Link goal"
                      className="w-full rounded border border-zinc-200 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="">+ Link goal...</option>
                      {goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                    {onCreateTaskFromNote && (
                      <button
                        type="button"
                        onClick={() => onCreateTaskFromNote(activeNote)}
                        data-testid="knowledge-create-task-btn"
                        className="w-full rounded border border-zinc-200 px-2 py-1 text-left text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        + Create Task from Note
                      </button>
                    )}
                    {activeNote.linkedGoalIds.map((gid) => {
                      const g = goalMap.get(gid)
                      return (
                        <div key={gid} className="flex items-center justify-between gap-1 rounded bg-zinc-50 px-2 py-1 dark:bg-zinc-900">
                          <button
                            type="button"
                            onClick={() => g && onNavigateGoal?.(g.id)}
                            className="truncate text-left underline"
                          >
                            {g ? g.title : 'Unavailable goal'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeState(unlinkNoteFromEntity(state, activeNote.id, 'goal', gid))}
                            className="text-zinc-400 hover:text-red-600"
                          >
                            ×
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
