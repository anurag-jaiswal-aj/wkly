import { getDemoTasksForDate } from './heroDemoData'

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg)
}

function eachDay(start: Date, end: Date): string[] {
  const days: string[] = []
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  while (cur <= end) {
    const y = cur.getFullYear()
    const m = String(cur.getMonth() + 1).padStart(2, '0')
    const d = String(cur.getDate()).padStart(2, '0')
    days.push(`${y}-${m}-${d}`)
    cur.setDate(cur.getDate() + 1)
  }
  return days
}

function assertRange(label: string, start: Date, end: Date) {
  const days = eachDay(start, end)
  let populated = 0
  let minTasks = Infinity
  let maxTasks = 0

  for (const d of days) {
    const tasks = getDemoTasksForDate(d)
    const tasksAgain = getDemoTasksForDate(d)
    assert(JSON.stringify(tasks) === JSON.stringify(tasksAgain), `${label}: non-deterministic output for ${d}`)
    if (tasks.length > 0) {
      populated++
      minTasks = Math.min(minTasks, tasks.length)
      maxTasks = Math.max(maxTasks, tasks.length)
      assert(tasks.length >= 2 && tasks.length <= 4, `${label}: ${d} had ${tasks.length} tasks`)
    }
  }

  const pct = (populated / days.length) * 100
  assert(pct >= 90, `${label}: population ${pct.toFixed(1)}% < 90%`)
  console.log(`[PASS] ${label}: ${populated}/${days.length} (${pct.toFixed(1)}%), min=${minTasks}, max=${maxTasks}`)
}

console.log('=== Hero Demo Data Distribution & Determinism Tests ===')
assertRange('Sep–Dec 2026', new Date(2026, 8, 1), new Date(2026, 11, 31))
assertRange('Jan–Dec 2027', new Date(2027, 0, 1), new Date(2027, 11, 31))
assertRange('Feb 2028 (leap year)', new Date(2028, 1, 1), new Date(2028, 1, 29))

// Leap day & year boundaries
for (const d of ['2026-12-31', '2027-01-01', '2027-12-31', '2028-01-01', '2028-02-29']) {
  const tasks = getDemoTasksForDate(d)
  assert(tasks.length === 0 || (tasks.length >= 2 && tasks.length <= 4), `Invalid count on ${d}`)
}

// Pinned Week 43 (Oct 22, 2026)
const oct22 = getDemoTasksForDate('2026-10-22')
assert(oct22.length === 4, `Expected 4 tasks on 2026-10-22, got ${oct22.length}`)
assert(oct22.filter((t) => t.done).length === 3, 'Expected 3 completed tasks on 2026-10-22')

console.log('All heroDemoData tests passed!')
