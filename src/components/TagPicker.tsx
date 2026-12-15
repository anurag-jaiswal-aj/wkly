import { useState, useRef, useEffect } from 'react'
import { Tag } from '@/types'
import { motion, AnimatePresence } from 'framer-motion'
import { getTagContrastColor, TAG_COLORS } from '@/utils/tagUtils'

interface TagPickerProps {
  selectedTags: Tag[]
  availableTags: Tag[]
  onTagAdd: (tag: Tag) => void
  onTagRemove: (tagId: string) => void
  onTagCreate: (name: string, color: string) => Promise<{ error?: unknown } | void>
  onTagUpdate?: (id: string, updates: Partial<Tag>) => Promise<{ error?: unknown } | void>
  onTagDelete?: (id: string) => Promise<{ error?: unknown } | void>
}

export default function TagPicker({
  selectedTags,
  availableTags,
  onTagAdd,
  onTagRemove,
  onTagCreate,
  onTagUpdate,
  onTagDelete,
}: TagPickerProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [formMode, setFormMode] = useState<'none' | 'create' | 'edit'>('none')
  const [editingTagId, setEditingTagId] = useState<string | null>(null)
  const [tagNameInput, setTagNameInput] = useState('')
  const [selectedColor, setSelectedColor] = useState(TAG_COLORS[0].value)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
        setFormMode('none')
        setEditingTagId(null)
        setSearchQuery('')
        setFormError(null)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen])

  const filteredTags = availableTags.filter(
    (tag) =>
      !selectedTags.find((t) => t.id === tag.id) &&
      tag.name.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const resetForm = () => {
    setFormMode('none')
    setEditingTagId(null)
    setTagNameInput('')
    setSelectedColor(TAG_COLORS[0].value)
    setFormError(null)
    setConfirmingDeleteId(null)
  }

  const extractErrorMessage = (err: unknown, fallback: string): string => {
    if (err && typeof err === 'object') {
      const code = (err as { code?: string }).code
      const message = (err as { message?: string }).message
      if (code === '23505' || message?.toLowerCase().includes('duplicate')) {
        return 'A tag with this name already exists.'
      }
      if (message) return message
    }
    return fallback
  }

  const handleSubmitForm = async () => {
    const trimmed = tagNameInput.trim()
    if (!trimmed || submitting) return

    setSubmitting(true)
    setFormError(null)
    try {
      if (formMode === 'create') {
        const result = await onTagCreate(trimmed, selectedColor)
        if (result && typeof result === 'object' && 'error' in result && result.error) {
          setFormError(extractErrorMessage(result.error, 'Failed to create tag.'))
          return
        }
        resetForm()
        setIsOpen(false)
        setSearchQuery('')
      } else if (formMode === 'edit' && editingTagId && onTagUpdate) {
        const result = await onTagUpdate(editingTagId, {
          name: trimmed,
          color: selectedColor,
        })
        if (result && typeof result === 'object' && 'error' in result && result.error) {
          setFormError(extractErrorMessage(result.error, 'Failed to update tag.'))
          return
        }
        resetForm()
      }
    } catch (err: unknown) {
      setFormError(extractErrorMessage(err, 'Failed to save tag.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteTag = async (tag: Tag) => {
    if (!onTagDelete || submitting) return
    setSubmitting(true)
    setFormError(null)
    try {
      const result = await onTagDelete(tag.id)
      if (result && typeof result === 'object' && 'error' in result && result.error) {
        setFormError(extractErrorMessage(result.error, 'Failed to delete tag.'))
      } else {
        setConfirmingDeleteId(null)
      }
    } catch (err: unknown) {
      setFormError(extractErrorMessage(err, 'Failed to delete tag.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDropdownKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (formMode !== 'none') {
        resetForm()
        requestAnimationFrame(() => searchInputRef.current?.focus())
      } else {
        setIsOpen(false)
        setSearchQuery('')
        setFormError(null)
        requestAnimationFrame(() => triggerRef.current?.focus())
      }
    }
  }

  return (
    <div className="relative" ref={dropdownRef} onKeyDown={handleDropdownKeyDown}>
      <label htmlFor="tag-picker-trigger" className="block text-sm font-medium mb-2">
        Tags
      </label>

      {/* Selected Tags */}
      {selectedTags.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {selectedTags.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium max-w-full"
              style={{ backgroundColor: tag.color, color: getTagContrastColor(tag.color) }}
            >
              <span className="truncate max-w-[180px]">{tag.name}</span>
              <button
                type="button"
                onClick={() => onTagRemove(tag.id)}
                aria-label={`Remove tag ${tag.name}`}
                className="hover:bg-black/10 dark:hover:bg-white/20 rounded-full p-0.5 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-current flex-shrink-0"
              >
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Add Tag Button */}
      <button
        ref={triggerRef}
        id="tag-picker-trigger"
        type="button"
        aria-expanded={isOpen}
        onClick={() => {
          const nextOpen = !isOpen
          setIsOpen(nextOpen)
          if (nextOpen) {
            setFormError(null)
            requestAnimationFrame(() => searchInputRef.current?.focus())
          }
        }}
        className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded
                 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors text-left
                 flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
      >
        <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Add tag
      </button>

      {/* Dropdown */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute z-20 mt-2 w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg overflow-hidden"
          >
            {formMode === 'none' ? (
              <>
                {/* Search */}
                <div className="p-2 border-b border-gray-200 dark:border-gray-800">
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tags..."
                    aria-label="Search tags"
                    className="w-full px-3 py-2 text-sm bg-gray-50 dark:bg-gray-950 rounded
                             border border-gray-200 dark:border-gray-800
                             focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                  />
                </div>

                {formError && (
                  <div role="alert" className="mx-2 mt-2 px-3 py-2 text-xs rounded bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                    {formError}
                  </div>
                )}

                {/* Tag List */}
                <div className="max-h-48 overflow-y-auto" role="list" aria-label="Available tags">
                  {filteredTags.length > 0 ? (
                    filteredTags.map((tag) => (
                      <div
                        key={tag.id}
                        role="listitem"
                        className="flex items-center justify-between gap-1 px-2 py-1 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onTagAdd(tag)
                            setSearchQuery('')
                          }}
                          className="flex-1 min-w-0 px-1.5 py-1.5 text-sm text-left flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white rounded"
                        >
                          <span
                            className="w-3 h-3 rounded-full flex-shrink-0"
                            style={{ backgroundColor: tag.color }}
                          />
                          <span className="truncate">{tag.name}</span>
                        </button>
                        {(onTagUpdate || onTagDelete) && (
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            {onTagUpdate && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormMode('edit')
                                  setEditingTagId(tag.id)
                                  setTagNameInput(tag.name)
                                  setSelectedColor(tag.color)
                                  setFormError(null)
                                  requestAnimationFrame(() => nameInputRef.current?.focus())
                                }}
                                disabled={submitting}
                                aria-label={`Edit tag ${tag.name}`}
                                className="p-1.5 rounded text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                              >
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                  <path d="M12 20h9M16.5 3.5a2.121 2.121 0 113 3L7 19l-4 1 1-4 12.5-12.5z" />
                                </svg>
                              </button>
                            )}
                            {onTagDelete && confirmingDeleteId === tag.id ? (
                              <div className="flex items-center gap-1" role="group" aria-label={`Confirm deletion of tag ${tag.name}`}>
                                <span className="text-[11px] text-red-600 dark:text-red-400 font-medium px-1">
                                  Delete?
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTag(tag)}
                                  disabled={submitting}
                                  aria-label={`Confirm delete tag ${tag.name}`}
                                  className="px-1.5 py-0.5 text-[11px] font-medium rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmingDeleteId(null)}
                                  disabled={submitting}
                                  aria-label={`Cancel delete tag ${tag.name}`}
                                  className="px-1.5 py-0.5 text-[11px] font-medium rounded text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : onTagDelete ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError(null)
                                  setConfirmingDeleteId(tag.id)
                                }}
                                disabled={submitting}
                                aria-label={`Delete tag ${tag.name}`}
                                className="p-1.5 rounded text-gray-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                              >
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                  <path d="M3 6h18M8 6V4h8v2m1 0v14a2 2 0 01-2 2H9a2 2 0 01-2-2V6h10z" />
                                </svg>
                              </button>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ))
                  ) : searchQuery ? (
                    <div className="px-3 py-8 text-center text-sm text-gray-500">
                      No tags found
                    </div>
                  ) : (
                    <div className="px-3 py-8 text-center text-sm text-gray-500">
                      No tags available
                    </div>
                  )}
                </div>

                {/* Create New */}
                <div className="p-2 border-t border-gray-200 dark:border-gray-800">
                  <button
                    type="button"
                    onClick={() => {
                      setFormMode('create')
                      setEditingTagId(null)
                      setTagNameInput('')
                      setSelectedColor(TAG_COLORS[0].value)
                      setFormError(null)
                      requestAnimationFrame(() => nameInputRef.current?.focus())
                    }}
                    className="w-full px-3 py-2 text-sm text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800
                             rounded transition-colors flex items-center gap-2 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                  >
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 8v8M8 12h8" />
                    </svg>
                    Create new tag
                  </button>
                </div>
              </>
            ) : (
              /* Create / Edit Tag Form */
              <div className="p-4">
                <h4 className="text-sm font-medium mb-3">
                  {formMode === 'edit' ? 'Edit Tag' : 'Create New Tag'}
                </h4>

                <input
                  ref={nameInputRef}
                  type="text"
                  value={tagNameInput}
                  onChange={(e) => {
                    setTagNameInput(e.target.value)
                    if (formError) setFormError(null)
                  }}
                  placeholder="Tag name"
                  aria-label={formMode === 'edit' ? 'Edit tag name' : 'New tag name'}
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded mb-3
                           bg-white dark:bg-gray-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleSubmitForm()
                    }
                  }}
                />

                <div className="mb-3">
                  <span className="text-xs text-gray-600 dark:text-gray-400 mb-2 block">
                    Color
                  </span>
                  <div className="grid grid-cols-5 gap-2">
                    {TAG_COLORS.map((color) => (
                      <button
                        key={color.value}
                        type="button"
                        onClick={() => setSelectedColor(color.value)}
                        aria-pressed={selectedColor === color.value}
                        className={`w-full aspect-square rounded border-2 transition-all ${
                          selectedColor === color.value
                            ? 'border-gray-900 dark:border-gray-100 scale-110'
                            : 'border-transparent hover:scale-105'
                        }`}
                        style={{ backgroundColor: color.value }}
                        title={color.name}
                        aria-label={`Select color ${color.name}`}
                      />
                    ))}
                  </div>
                </div>

                {formError && (
                  <div role="alert" className="mb-3 px-3 py-2 text-xs rounded bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
                    {formError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={resetForm}
                    disabled={submitting}
                    className="flex-1 px-3 py-2 text-sm border border-gray-300 dark:border-gray-700 rounded
                             hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSubmitForm()}
                    disabled={!tagNameInput.trim() || submitting}
                    className="flex-1 px-3 py-2 text-sm bg-black dark:bg-white text-white dark:text-black rounded
                             hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity font-medium"
                  >
                    {submitting ? 'Saving...' : formMode === 'edit' ? 'Save' : 'Create'}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
