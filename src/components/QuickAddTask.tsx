import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { parseNaturalLanguage, getParseExamples, formatParsedDuration, ParsedTask } from '@/utils/naturalLanguageParser'
import { format, parseISO } from 'date-fns'

interface QuickAddTaskProps {
  onCreateTask: (task: ParsedTask) => void | boolean | Promise<void | boolean>
  defaultDate?: string
}

export default function QuickAddTask({ onCreateTask, defaultDate }: QuickAddTaskProps) {
  const [input, setInput] = useState('')
  const [preview, setPreview] = useState<ParsedTask | null>(null)
  const [showExamples, setShowExamples] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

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
    if (!input.trim() || isSubmitting) return

    const parsed = parseNaturalLanguage(input)
    if (defaultDate && !parsed.hasExplicitDate) {
      parsed.date = defaultDate
    }

    setIsSubmitting(true)
    try {
      const result = await onCreateTask(parsed)
      if (result !== false) {
        setInput('')
        setPreview(null)
      }
    } finally {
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
      <form onSubmit={handleSubmit} className="relative">
        <div className="relative">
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
            placeholder="Type naturally: 'Finish report tomorrow 3pm high priority 60m'"
            className="w-full px-3.5 py-2 pr-11 text-sm border border-gray-300 dark:border-gray-700 rounded-lg
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus:border-black dark:focus:border-white
                     bg-white dark:bg-gray-950
                     transition-all"
            autoComplete="off"
            aria-label="Quick add task"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSubmitting}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md
                     text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800
                     disabled:text-gray-300 dark:disabled:text-gray-700
                     disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white"
            aria-label="Create task"
          >
            <span className="material-symbols-outlined" aria-hidden="true">add_circle</span>
          </button>
        </div>

        {/* Preview of parsed task */}
        <AnimatePresence>
          {preview && input.trim() && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute z-30 mt-2 w-full p-3 bg-white dark:bg-gray-900 
                       border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg"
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
    </div>
  )
}
