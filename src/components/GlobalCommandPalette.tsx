import { useEffect, useMemo, useRef, useState } from 'react'
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap'
import {
  getRecentCommandsStorageKey,
  groupCommands,
  loadRecentCommandIds,
  recordRecentCommandId,
  saveRecentCommandIds,
  type CommandItem,
} from '@/utils/commandPalette'

interface GlobalCommandPaletteProps {
  isOpen: boolean
  onClose: () => void
  commands: CommandItem[]
  userId?: string | null
}

export default function GlobalCommandPalette({
  isOpen,
  onClose,
  commands,
  userId,
}: GlobalCommandPaletteProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useModalFocusTrap(isOpen, dialogRef, onClose, inputRef)

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const storageKey = getRecentCommandsStorageKey(userId)
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    loadRecentCommandIds(typeof localStorage !== 'undefined' ? localStorage : null, storageKey)
  )

  useEffect(() => {
    if (isOpen) {
      setQuery('')
      setActiveIndex(0)
      setRecentIds(
        loadRecentCommandIds(typeof localStorage !== 'undefined' ? localStorage : null, storageKey)
      )
    }
  }, [isOpen, storageKey])

  const groups = useMemo(
    () => groupCommands(commands, recentIds, query),
    [commands, recentIds, query]
  )

  const flatItems = useMemo(
    () => groups.flatMap((g) => g.items),
    [groups]
  )

  useEffect(() => {
    if (activeIndex >= flatItems.length) {
      setActiveIndex(0)
    }
  }, [activeIndex, flatItems.length])

  if (!isOpen) return null

  const executeItem = (item: CommandItem) => {
    const nextRecent = recordRecentCommandId(recentIds, item.id)
    setRecentIds(nextRecent)
    saveRecentCommandIds(typeof localStorage !== 'undefined' ? localStorage : null, storageKey, nextRecent)
    onClose()
    item.onExecute()
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (flatItems.length === 0) return
      setActiveIndex((prev) => (prev + 1) % flatItems.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (flatItems.length === 0) return
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length)
    } else if (e.key === 'Home') {
      e.preventDefault()
      if (flatItems.length === 0) return
      setActiveIndex(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      if (flatItems.length === 0) return
      setActiveIndex(flatItems.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const target = flatItems[activeIndex]
      if (target) executeItem(target)
    }
  }

  const activeOptionId = flatItems[activeIndex] ? `command-palette-option-${activeIndex}` : undefined

  let runningIndex = -1

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Command Center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm px-3 pt-16 sm:pt-24 pb-6 overflow-y-auto"
    >
      <div
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl bg-landing-card border border-landing-border-strong rounded-landing-window shadow-landing-elevated overflow-hidden"
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-landing-border-subtle">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-landing-text-tertiary shrink-0"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            placeholder="Type a command or destination..."
            aria-label="Search commands"
            aria-controls="command-palette-listbox"
            className="flex-1 min-w-0 bg-transparent text-sm text-landing-text-primary placeholder:text-landing-text-tertiary focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setActiveIndex(0)
                inputRef.current?.focus()
              }}
              aria-label="Clear search"
              className="px-1.5 py-0.5 text-[11px] rounded text-landing-text-tertiary hover:text-landing-text-primary hover:bg-landing-inset transition-colors"
            >
              ×
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-landing-mono rounded border border-landing-border-subtle text-landing-text-tertiary">
            ESC
          </kbd>
        </div>

        {/* Categorized Results */}
        <div
          id="command-palette-listbox"
          role="listbox"
          aria-label="Available commands"
          className="max-h-[55vh] overflow-y-auto p-2 space-y-3"
        >
          {flatItems.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-3">
              <div className="space-y-1">
                <p className="text-sm font-medium text-landing-text-primary">No matching commands</p>
                <p className="text-xs text-landing-text-secondary">
                  Jump to a common destination or clear your search:
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {['Planner', 'Projects', 'Goals', 'Focus', 'New Task'].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setQuery(suggestion)
                      setActiveIndex(0)
                      inputRef.current?.focus()
                    }}
                    className="px-2.5 py-1 text-xs rounded-full border border-landing-border-subtle bg-landing-inset text-landing-text-secondary hover:text-landing-text-primary hover:border-landing-border-strong transition-colors"
                  >
                    {suggestion}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    setActiveIndex(0)
                    inputRef.current?.focus()
                  }}
                  className="px-2.5 py-1 text-xs rounded-full border border-landing-border-strong text-landing-text-primary hover:bg-landing-inset transition-colors"
                >
                  Clear search
                </button>
              </div>
            </div>
          ) : (
            groups.map((group) => {
              const headerId = `command-group-${group.label.toLowerCase().replace(/\s+/g, '-')}`
              return (
              <div key={group.label} role="group" aria-labelledby={headerId} className="space-y-0.5">
                <div
                  id={headerId}
                  className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-landing-text-tertiary flex items-center justify-between"
                >
                  <span>{group.label}</span>
                  <span className="font-landing-mono tabular-nums">{group.items.length}</span>
                </div>
                {group.items.map((item) => {
                  runningIndex += 1
                  const idx = runningIndex
                  const isActive = idx === activeIndex
                  return (
                    <button
                      key={`${group.label}-${item.id}`}
                      id={`command-palette-option-${idx}`}
                      ref={(el) => {
                        if (isActive && el) {
                          el.scrollIntoView({ block: 'nearest' })
                        }
                      }}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-landing-control text-left text-sm transition-colors focus:outline-none ${
                        isActive
                          ? 'bg-black text-white dark:bg-white dark:text-black'
                          : 'text-landing-text-primary hover:bg-landing-inset'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="material-symbols-outlined text-[18px] leading-none w-[18px] h-[18px] shrink-0 overflow-hidden"
                      >
                        {item.icon}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block truncate font-medium">{item.label}</span>
                        {item.description && (
                          <span
                            className={`block truncate text-[11px] ${
                              isActive
                                ? 'text-white/75 dark:text-black/70'
                                : 'text-landing-text-tertiary'
                            }`}
                          >
                            {item.description}
                          </span>
                        )}
                      </span>
                      {item.shortcut && (
                        <kbd
                          className={`text-[10px] font-landing-mono px-1.5 py-0.5 rounded border shrink-0 ${
                            isActive
                              ? 'border-white/30 text-white/80 dark:border-black/30 dark:text-black/80'
                              : 'border-landing-border-subtle text-landing-text-tertiary'
                          }`}
                        >
                          {item.shortcut}
                        </kbd>
                      )}
                    </button>
                  )
                })}
              </div>
              )
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-landing-border-subtle bg-landing-inset/50 text-[11px] text-landing-text-tertiary">
          <span className="hidden sm:inline">↑↓ to navigate · ↵ to run · Esc to close</span>
          <span className="sm:hidden">Tap a command to run</span>
          <span aria-live="polite" className="font-landing-mono tabular-nums">
            {flatItems.length} {flatItems.length === 1 ? 'command' : 'commands'}
          </span>
        </div>
      </div>
    </div>
  )
}
