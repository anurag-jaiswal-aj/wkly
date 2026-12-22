import { format, parseISO, addDays, nextMonday, nextTuesday, nextWednesday, nextThursday, nextFriday, nextSaturday, nextSunday, isValid } from 'date-fns'

export interface ParsedTask {
  title: string
  date: string
  hasExplicitDate?: boolean
  time?: string
  durationMinutes?: number
  priority?: 'low' | 'medium' | 'high'
  description?: string
}

export function formatParsedDuration(minutes: number): string {
  const rounded = Math.round(minutes)
  if (rounded < 60) return `${rounded}m`
  const h = Math.floor(rounded / 60)
  const m = rounded % 60
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

const PRIORITY_KEYWORDS = {
  high: ['urgent', 'important', 'critical', 'asap', 'high priority', 'high', '!!!', '!!'],
  medium: ['medium priority', 'medium', 'normal', '!'],
  low: ['low priority', 'low', 'maybe', 'someday']
}

const DAY_KEYWORDS = {
  today: () => new Date(),
  tomorrow: () => addDays(new Date(), 1),
  monday: () => nextMonday(new Date()),
  mon: () => nextMonday(new Date()),
  tuesday: () => nextTuesday(new Date()),
  tue: () => nextTuesday(new Date()),
  wednesday: () => nextWednesday(new Date()),
  wed: () => nextWednesday(new Date()),
  thursday: () => nextThursday(new Date()),
  thu: () => nextThursday(new Date()),
  friday: () => nextFriday(new Date()),
  fri: () => nextFriday(new Date()),
  saturday: () => nextSaturday(new Date()),
  sat: () => nextSaturday(new Date()),
  sunday: () => nextSunday(new Date()),
  sun: () => nextSunday(new Date())
}


const DATE_PATTERNS = [
  /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/, // MM/DD or MM/DD/YYYY
  /(\d{4})-(\d{1,2})-(\d{1,2})/, // YYYY-MM-DD
]

export function parseNaturalLanguage(input: string): ParsedTask {
  let remainingText = input
  let date = format(new Date(), 'yyyy-MM-dd')
  let hasExplicitDate = false
  let time: string | undefined
  let durationMinutes: number | undefined
  let priority: 'low' | 'medium' | 'high' | undefined
  let description: string | undefined

  // Extract priority
  for (const [level, keywords] of Object.entries(PRIORITY_KEYWORDS)) {
    for (const keyword of keywords) {
      // If the keyword contains only punctuation (like '!!!'), \b won't work correctly.
      const isPunctuation = /^[^\w\s]+$/.test(keyword)
      const regex = isPunctuation
        ? new RegExp(`(?:^|\\s)${keyword.replace(/([.?*+^$[\]\\(){}|-])/g, "\\$1")}(?:\\s|$)`, 'gi')
        : new RegExp(`\\b${keyword}\\b`, 'gi')

      if (regex.test(remainingText)) {
        priority = level as 'low' | 'medium' | 'high'
        remainingText = remainingText.replace(regex, ' ').trim()
        break
      }
    }
    if (priority) break
  }

  // Extract time
  // Match either: "at 5", "at 5:30", "at 5pm", "5:30pm", "5pm", or "15:00"
  // But avoid accidentally matching just "02" in "02/15"
  const timeRegex = /\b(?:at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?|(\d{1,2}):(\d{2})\s*(am|pm)?|(\d{1,2})(?::(\d{2}))?\s*(am|pm))\b/i
  const timeMatch = remainingText.match(timeRegex)
  if (timeMatch) {
    let hours = parseInt(timeMatch[1] || timeMatch[4] || timeMatch[7])
    const minutesStr = timeMatch[2] || timeMatch[5] || timeMatch[8] || '00'
    const minutesNum = parseInt(minutesStr)
    const meridiem = (timeMatch[3] || timeMatch[6] || timeMatch[9] || '').toLowerCase()

    if (meridiem) {
      if (hours >= 1 && hours <= 12) {
        if (meridiem === 'pm' && hours < 12) hours += 12
        if (meridiem === 'am' && hours === 12) hours = 0
      } else {
        hours = -1
      }
    }

    if (hours >= 0 && hours <= 23 && minutesNum >= 0 && minutesNum <= 59) {
      time = `${hours.toString().padStart(2, '0')}:${minutesStr.padStart(2, '0')}`
      remainingText = remainingText.replace(timeMatch[0], ' ').trim()
    }
  }

  // Extract duration (e.g. "1h 30m", "1h30m", "1.5h", "2 hours", "60m", "45 mins", "for 30 minutes")
  const compoundDurationRegex = /(?:\bfor\s+)?\b(\d+)\s*(?:h|hr|hrs|hour|hours)\s*(\d+)\s*(?:m|min|mins|minute|minutes)\b/i
  const compoundMatch = remainingText.match(compoundDurationRegex)
  if (compoundMatch) {
    const total = parseInt(compoundMatch[1], 10) * 60 + parseInt(compoundMatch[2], 10)
    if (total > 0 && total <= 480) {
      durationMinutes = total
      remainingText = remainingText.replace(compoundMatch[0], ' ').trim()
    }
  } else {
    const singleDurationRegex = /(?:\bfor\s+)?\b(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|min|m)\b/i
    const singleMatch = remainingText.match(singleDurationRegex)
    if (singleMatch) {
      const value = parseFloat(singleMatch[1])
      const unit = singleMatch[2].toLowerCase()
      const total = unit.startsWith('h') ? Math.round(value * 60) : Math.round(value)
      if (Number.isFinite(total) && total > 0 && total <= 480) {
        durationMinutes = total
        remainingText = remainingText.replace(singleMatch[0], ' ').trim()
      }
    }
  }

  // Extract date from keywords (tomorrow, friday, etc.), stripping an immediately preceding preposition
  for (const [keyword, getDate] of Object.entries(DAY_KEYWORDS)) {
    const regex = new RegExp(`(?:\\b(?:on|by|for)\\s+)?\\b${keyword}\\b`, 'gi')
    if (regex.test(remainingText)) {
      date = format(getDate(), 'yyyy-MM-dd')
      hasExplicitDate = true
      remainingText = remainingText.replace(regex, '').trim()
      break
    }
  }

  // Extract date from patterns (MM/DD, YYYY-MM-DD, etc.)
  if (!hasExplicitDate) {
    for (const pattern of DATE_PATTERNS) {
      const match = remainingText.match(pattern)
      if (match) {
        try {
          let parsedDate: Date | null = null

          if (pattern === DATE_PATTERNS[0]) {
            // MM/DD or MM/DD/YYYY (reject calendar rollovers like 02/31 -> 03/03)
            const month = parseInt(match[1])
            const day = parseInt(match[2])
            const year = match[3] ? parseInt(match[3]) : new Date().getFullYear()
            const candidate = new Date(year, month - 1, day)
            if (
              candidate.getFullYear() === year &&
              candidate.getMonth() === month - 1 &&
              candidate.getDate() === day
            ) {
              parsedDate = candidate
            }
          } else if (pattern === DATE_PATTERNS[1]) {
            // YYYY-MM-DD
            parsedDate = parseISO(match[0])
          }

          if (parsedDate && isValid(parsedDate)) {
            date = format(parsedDate, 'yyyy-MM-dd')
            hasExplicitDate = true
            remainingText = remainingText.replace(match[0], '').trim()
            break
          }
        } catch (e) {
          // Continue to next pattern
        }
      }
    }
  }

  // Extract "in X days"
  const inDaysMatch = remainingText.match(/\bin\s+(\d+)\s+days?\b/i)
  if (inDaysMatch) {
    const daysToAdd = parseInt(inDaysMatch[1])
    date = format(addDays(new Date(), daysToAdd), 'yyyy-MM-dd')
    hasExplicitDate = true
    remainingText = remainingText.replace(inDaysMatch[0], '').trim()
  }

  // Extract "next week"
  if (/\bnext\s+week\b/i.test(remainingText)) {
    date = format(addDays(new Date(), 7), 'yyyy-MM-dd')
    hasExplicitDate = true
    remainingText = remainingText.replace(/(?:\b(?:on|by|for)\s+)?\bnext\s+week\b/gi, '').trim()
  }

  // Normalize whitespace and trim dangling trailing prepositions only (preserve in-title phrases like "Go to gym")
  remainingText = remainingText
    .replace(/\s+/g, ' ')
    .replace(/\s+\b(?:on|at|for|to|by)\s*$/i, '')
    .trim()

  // What's left is the title (and possibly description)
  const title = remainingText || 'New Task'

  return {
    title,
    date,
    hasExplicitDate,
    time,
    durationMinutes,
    priority,
    description
  }
}

export function getParseExamples(): string[] {
  return [
    'Buy milk tomorrow',
    'Finish portfolio tomorrow high priority 60m',
    'Team meeting Friday at 2pm 45m',
    'Submit report by Monday high priority',
    'Dentist appointment 02/15 at 10am 1h',
    'Workout today at 6am 30 min',
    'Call mom in 3 days',
    'Project deadline next week urgent'
  ]
}
