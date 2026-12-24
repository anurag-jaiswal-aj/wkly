import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { parseNaturalLanguage, getParseExamples, formatParsedDuration, ParsedTask } from '@/utils/naturalLanguageParser'
import { format, parseISO } from 'date-fns'
import type { Project } from '@/utils/projectsAndGoals'

export interface QuickAddParsedTask extends ParsedTask {
  projectId?: string | null
}

interface QuickAddTaskProps {
  onCreateTask: (task: QuickAddParsedTask) => void | boolean | Promise<void | boolean>
  defaultDate?: string
  projects?: Project[]
  defaultProjectId?: string | null
  placeholder?: string
  submitLabel?: string
}

export default function QuickAddTask({
  onCreateTask,
  defaultDate,
  projects = [],
  defaultProjectId = null,
  placeholder = "Type naturally: 'Finish report tomorrow 3pm high priority 60m'...",
  submitLabel = 'Add',
}: QuickAddTaskProps) {
  const [input, setInput] = useState('')
  const [preview, setPreview] = useState<ParsedTask | null>(null)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(defaultProjectId)
  const [showExamples, setShowExamples] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const submittingRef = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const activeProjects = projects.filter((p) => p.status !== 'archived' || p.id === selectedProjectId)

  useEffect(() => {
    if (input.trim()) {
      const parsed = parseNaturalLanguage(input)
      if (defaultDate && !parsed.hasExplicitDate) {
        parsed.date = defaultDate
      }
      setPreview(parsed)
    } else {
      setPreview(null)
    }
  }, [input, defaultDate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || isSubmitting || submittingRef.current) return

    const parsed = parseNaturalLanguage(input)
    if (defaultDate && !parsed.hasExplicitDate) {
      parsed.date = defaultDate
    }

    submittingRef.current = true
    setIsSubmitting(true)
    setSubmitError(null)
    try {
      const result = await onCreateTask({
        ...parsed,
        projectId: selectedProjectId,
      })
      if (result !== false) {
        setInput('')
        setPreview(null)
        setShowExamples(false)
      } else {
        setSubmitError('Could not create task. Please try again.')
      }
    } catch {
      setSubmitError('Could not create task. Please try again.')
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  const handleExampleClick = (example: string) => {
    setInput(example)
    inputRef.current?.focus()
    setShowExamples(false)
  }

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setShowExamples(false)
        }
      }}
    >
      <form onSubmit={handleSubmit} className="relative flex flex-wrap sm:flex-nowrap items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => !input && setShowExamples(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && showExamples) {
                setShowExamples(false)
              }
            }}
            placeholder={placeholder}
            className="w-full px-3.5 py-2 pr-11 text-sm border border-gray-300 dark:border-gray-700 rounded-lg
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus:border-black dark:focus:border-white
                     bg-white dark:bg-gray-950
                     transition-all"
            autoComplete="off"
            aria-label="Quick add task"
          />
          <button
            type="submit"
            aria-label={submitLabel}
            disabled={!input.trim() || isSubmitting}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md
                     text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800
                     disabled:text-gray-300 dark:disabled:text-gray-700
                     disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
          >
            <span className="material-symbols-outlined" aria-hidden="true">add_circle</span>
          </button>
        </div>

        {activeProjects.length > 0 && (
          <select
            value={selectedProjectId || ''}
            onChange={(e) => setSelectedProjectId(e.target.value || null)}
            aria-label="Assign project"
            className="h-9 px-2.5 text-xs border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-950 text-landing-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white shrink-0"
          >
            <option value="">No project</option>
            {activeProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        )}

        {/* Preview of parsed task */}
        <AnimatePresence>
          {preview && input.trim() && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute top-full left-0 z-30 mt-2 w-full p-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg pointer-events-none"
            >
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-2">Preview:</div>
              <div className="space-y-1.5">
                <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                  {preview.title}
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 rounded">
                    {format(parseISO(preview.date), 'MMM d, yyyy')}
                    {!preview.hasExplicitDate && (
                      <span className="ml-1 text-gray-500 dark:text-gray-400">(default)</span>
                    )}
                  </span>
                  {preview.time && (
                    <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 rounded tabular-nums">
                      {preview.time}
                    </span>
                  )}
                  {preview.durationMinutes !== undefined && (
                    <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 rounded tabular-nums">
                      ~{formatParsedDuration(preview.durationMinutes)}
                    </span>
                  )}
                  {preview.priority && (
                    <span className={`px-2 py-0.5 rounded-landing-badge border capitalize font-medium ${
                      preview.priority === 'high' 
                        ? 'bg-gray-900 dark:bg-gray-100 text-white dark:text-black border-gray-900 dark:border-gray-100'
                        : 'bg-landing-inset text-landing-text-secondary border-landing-border-subtle'
                    }`}>
                      {preview.priority}
                    </span>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Examples dropdown */}
        <AnimatePresence>
          {showExamples && !input && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute z-10 mt-2 w-full p-3 bg-white dark:bg-gray-800 
                       border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg"
            >
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                Try examples:
              </div>
              <div className="space-y-1">
                {getParseExamples().map((example, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => handleExampleClick(example)}
                    className="w-full text-left px-2 py-1.5 text-sm text-gray-700 dark:text-gray-300
                             hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
      {submitError && (
        <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
          {submitError}
        </p>
      )}
    </div>
  )
}
