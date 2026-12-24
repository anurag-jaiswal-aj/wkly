/**
 * Centralized cleanup of user-scoped Wkly browser storage keys on account deletion.
 *
 * Keeps Demo Mode keys (`wkly_demo_*`), anonymous fallback keys (`*_anon`),
 * other users' keys, and unrelated browser storage completely untouched.
 */

export function getUserExactLocalStorageKeys(userId: string): string[] {
  return [
    `wkly_offline_queue_${userId}`,
    `wkly_focus_state_${userId}`,
    `wkly_focus_history_${userId}`,
    `wkly_outbox_seq_${userId}`,
    `wkly_onboarding_seen_${userId}`,
    `wkly_task_estimates_${userId}`,
    `wkly_dismissed_calibrations_${userId}`,
    `wkly_task_templates_${userId}`,
    `wkly_time_blocks_${userId}`,
    `wkly_projects_goals_${userId}`,
    `wkly_habits_routines_${userId}`,
    `wkly_work_prefs_${userId}`,
    `wkly_recent_commands_${userId}`,
    `wkly_saved_views_v1_${userId}`,
    `wkly_home_sections_v1_${userId}`,
    `wkly_inbox_triage_v1:${userId}`,
    `wkly_notifications_state_v1_${userId}`,
    `wkly_knowledge_hub_v1_${userId}`,
    `wkly_workspace_outbox_v1_${userId}`,
  ]
}

export function getUserLocalStoragePrefixes(userId: string): string[] {
  return [
    `wkly_personal_plan_${userId}_`,
    `wkly_daily_capacity_${userId}_`,
    `wkly_notified_${userId}_`,
    `wkly_daily_${userId}_`,
  ]
}

export function getUserSessionStorageKeys(userId: string): string[] {
  return [
    `wkly_planner_view_${userId}`,
    `wkly_planner_date_${userId}`,
  ]
}

export function clearUserLocalData(
  userId: string | null | undefined,
  localStorageRef: Pick<Storage, 'length' | 'key' | 'removeItem'> | null | undefined,
  sessionStorageRef?: Pick<Storage, 'removeItem'> | null
): void {
  const uid = userId?.trim()
  if (!uid) return

  if (localStorageRef) {
    try {
      for (const key of getUserExactLocalStorageKeys(uid)) {
        localStorageRef.removeItem(key)
      }
      const prefixes = getUserLocalStoragePrefixes(uid)
      for (let i = localStorageRef.length - 1; i >= 0; i--) {
        const key = localStorageRef.key(i)
        if (key && prefixes.some((prefix) => key.startsWith(prefix))) {
          localStorageRef.removeItem(key)
        }
      }
    } catch {
      // Ignore storage errors consistently with existing account deletion semantics
    }
  }

  if (sessionStorageRef) {
    try {
      for (const key of getUserSessionStorageKeys(uid)) {
        sessionStorageRef.removeItem(key)
      }
    } catch {
      // Ignore sessionStorage errors consistently with existing account deletion semantics
    }
  }
}
