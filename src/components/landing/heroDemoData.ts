export interface DemoTask {
  id: string
  date: string // YYYY-MM-DD
  title: string
  tag: string
  done: boolean
  subtasks?: string
}

const PINNED_TASKS: Record<string, DemoTask[]> = {
  '2026-10-19': [
    { id: 't-19-1', date: '2026-10-19', title: 'Weekly roadmap & sprint sync', tag: 'Planning', done: true, subtasks: '3/3' },
    { id: 't-19-2', date: '2026-10-19', title: 'Review Q4 product metrics deck', tag: 'Planning', done: true },
    { id: 't-19-3', date: '2026-10-19', title: 'Inbox zero & customer triage', tag: 'Deep Work', done: true },
  ],
  '2026-10-20': [
    { id: 't-20-1', date: '2026-10-20', title: 'Design system token migration', tag: 'Design', done: true, subtasks: '4/4' },
    { id: 't-20-2', date: '2026-10-20', title: 'Draft real-time collaboration RFC', tag: 'Engineering', done: true },
    { id: 't-20-3', date: '2026-10-20', title: '1-on-1 with senior frontend lead', tag: 'Planning', done: true },
    { id: 't-20-4', date: '2026-10-20', title: 'Audit web vital scores on landing', tag: 'Engineering', done: false },
  ],
  '2026-10-21': [
    { id: 't-21-1', date: '2026-10-21', title: 'Publish technical architecture writeup', tag: 'Research', done: true },
    { id: 't-21-2', date: '2026-10-21', title: 'Test Supabase migration script', tag: 'Engineering', done: true },
    { id: 't-21-3', date: '2026-10-21', title: 'Q4 infrastructure budget model', tag: 'Planning', done: false },
  ],
  '2026-10-22': [
    { id: 't-22-1', date: '2026-10-22', title: 'Refactor sortable task lists', tag: 'Engineering', done: true, subtasks: '2/3' },
    { id: 't-22-2', date: '2026-10-22', title: 'Implement Pomodoro timer widget', tag: 'Deep Work', done: true },
    { id: 't-22-3', date: '2026-10-22', title: 'User interview: Stripe designer', tag: 'Research', done: true },
    { id: 't-22-4', date: '2026-10-22', title: 'Review pull request #148 (keyboard shortcuts)', tag: 'Engineering', done: false },
  ],
  '2026-10-23': [
    { id: 't-23-1', date: '2026-10-23', title: 'Weekly retrospective & demo', tag: 'Planning', done: true },
    { id: 't-23-2', date: '2026-10-23', title: 'Cut v2.1-beta release candidate', tag: 'Engineering', done: true },
    { id: 't-23-3', date: '2026-10-23', title: 'Friday team social sync', tag: 'Planning', done: false },
  ],
  '2026-10-24': [
    { id: 't-24-1', date: '2026-10-24', title: 'Long trail run (14km) & recovery', tag: 'Deep Work', done: true },
    { id: 't-24-2', date: '2026-10-24', title: 'Read: Data-Intensive Applications', tag: 'Research', done: true },
    { id: 't-24-3', date: '2026-10-24', title: 'Weekly offsite prep & notes', tag: 'Planning', done: false },
  ],
  '2026-10-25': [
    { id: 't-25-1', date: '2026-10-25', title: 'Weekly review & plan upcoming sprint', tag: 'Planning', done: true },
    { id: 't-25-2', date: '2026-10-25', title: 'Meal prep & weekly grocery planning', tag: 'Planning', done: true },
    { id: 't-25-3', date: '2026-10-25', title: 'Calendar timeboxing for deep work', tag: 'Deep Work', done: false },
  ],
}

const TASK_TEMPLATES: Array<{ title: string; tag: string; subtasks?: string }> = [
  { title: 'Review project proposal', tag: 'Planning' },
  { title: 'Complete dashboard design', tag: 'Design', subtasks: '2/3' },
  { title: 'Prepare weekly report', tag: 'Planning' },
  { title: 'Review pull request', tag: 'Engineering' },
  { title: 'Team planning session', tag: 'Planning' },
  { title: 'Update project documentation', tag: 'Engineering' },
  { title: 'Research competitor products', tag: 'Research' },
  { title: 'Prepare presentation', tag: 'Design', subtasks: '3/4' },
  { title: 'Client feedback review', tag: 'Research' },
  { title: 'Finalize sprint backlog', tag: 'Planning' },
  { title: 'Refine landing page', tag: 'Design' },
  { title: 'Test authentication flow', tag: 'Engineering', subtasks: '1/2' },
  { title: 'Review analytics', tag: 'Research' },
  { title: 'Organize project tasks', tag: 'Deep Work' },
  { title: 'Optimize database queries', tag: 'Engineering' },
  { title: 'Audit mobile responsiveness', tag: 'Design' },
  { title: 'Write release changelog', tag: 'Planning' },
  { title: 'Deep focus architecture block', tag: 'Deep Work' },
]

function hashDate(dateStr: string): number {
  let h = 2166136261
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Deterministically generates 0 or 2-4 realistic tasks for any YYYY-MM-DD date.
 * ~92.3% of days are populated (hash % 13 !== 0).
 */
export function getDemoTasksForDate(dateStr: string): DemoTask[] {
  if (PINNED_TASKS[dateStr]) {
    return PINNED_TASKS[dateStr]
  }
  const h = hashDate(dateStr)
  if (h % 19 === 0) {
    return []
  }
  const count = 2 + (h % 3) // 2, 3, or 4 tasks
  const result: DemoTask[] = []
  for (let i = 0; i < count; i++) {
    const idx = (h + i * 7) % TASK_TEMPLATES.length
    const tpl = TASK_TEMPLATES[idx]
    const done = ((h >> (i + 1)) % 3) !== 0 // ~67% completed
    result.push({
      id: `gen-${dateStr}-${i}`,
      date: dateStr,
      title: tpl.title,
      tag: tpl.tag,
      done,
      subtasks: tpl.subtasks,
    })
  }
  return result
}
