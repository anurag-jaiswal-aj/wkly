import { Task } from '@/types';
import { matchesSearchQuery } from '@/utils/taskSlices';

export type RealtimePayload = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Record<string, unknown>;
  old: Record<string, unknown>;
};

export interface RealtimeResult {
  tasks: Task[];
  requireTagsForIds: string[];
}

export function applyRealtimeEvent(
  currentTasks: Task[],
  payload: RealtimePayload,
  searchQuery: string | undefined,
  startDate: string,
  endDate: string
): RealtimeResult {
  const { eventType, new: newRow, old: oldRow } = payload;
  const requireTagsForIds: string[] = [];
  const trimmedQuery = searchQuery?.trim() ?? '';

  if (eventType === 'DELETE') {
    const deletedId = typeof oldRow?.id === 'string' ? oldRow.id : null;
    if (!deletedId || !currentTasks.some((t) => t.id === deletedId)) {
      return {
        tasks: currentTasks,
        requireTagsForIds
      };
    }
    return {
      tasks: currentTasks.filter((t) => t.id !== deletedId),
      requireTagsForIds
    };
  }

  if (eventType === 'UPDATE') {
    const updatedTask = newRow as unknown as Task;
    const existingTask = currentTasks.find((t) => t.id === updatedTask.id);

    // Reject stale realtime UPDATE events up front so an out-of-order older
    // payload cannot overwrite or evict a newer optimistic/local task state.
    if (
      existingTask &&
      typeof updatedTask.version === 'number' &&
      typeof existingTask.version === 'number' &&
      updatedTask.version < existingTask.version
    ) {
      return { tasks: currentTasks, requireTagsForIds };
    }

    const exists = Boolean(existingTask);
    if (
      existingTask &&
      typeof updatedTask.version === 'number' &&
      typeof existingTask.version === 'number' &&
      updatedTask.version > existingTask.version
    ) {
      requireTagsForIds.push(updatedTask.id);
    }

    const mergeIfNewer = (t: Task) => {
      if (t.id !== updatedTask.id) return t;
      if (
        typeof updatedTask.version === 'number' &&
        typeof t.version === 'number' &&
        updatedTask.version < t.version
      ) {
        return t;
      }
      return { ...t, ...updatedTask };
    };

    if (trimmedQuery) {
      // Preserve existing client-hydrated tags/subtasks when evaluating whether
      // an updated task still matches active tag/subtask search filters.
      const candidateTask: Task = existingTask
        ? { ...existingTask, ...updatedTask }
        : updatedTask;
      const matches = matchesSearchQuery(candidateTask, trimmedQuery);

      if (matches) {
        if (exists) {
          return {
            tasks: currentTasks.map(mergeIfNewer),
            requireTagsForIds
          };
        } else {
          requireTagsForIds.push(updatedTask.id);
          return {
            tasks: [...currentTasks, updatedTask],
            requireTagsForIds
          };
        }
      } else {
        if (exists) {
          return {
            tasks: currentTasks.filter((t) => t.id !== updatedTask.id),
            requireTagsForIds
          };
        }
      }
      return { tasks: currentTasks, requireTagsForIds };
    }

    const isWithinWeek = updatedTask.date >= startDate && updatedTask.date <= endDate;

    if (exists && isWithinWeek) {
      return {
        tasks: currentTasks.map(mergeIfNewer),
        requireTagsForIds
      };
    } else if (exists && !isWithinWeek) {
      return {
        tasks: currentTasks.filter((t) => t.id !== updatedTask.id),
        requireTagsForIds
      };
    } else if (!exists && isWithinWeek) {
      requireTagsForIds.push(updatedTask.id);
      return {
        tasks: [...currentTasks, updatedTask],
        requireTagsForIds
      };
    }
    return { tasks: currentTasks, requireTagsForIds };
  }

  if (eventType === 'INSERT') {
    const newTask = newRow as unknown as Task;
    const exists = currentTasks.some((t) => t.id === newTask.id);

    if (exists) {
      return { tasks: currentTasks, requireTagsForIds };
    }

    if (trimmedQuery) {
      const matches = matchesSearchQuery(newTask, trimmedQuery);
      if (matches) {
        requireTagsForIds.push(newTask.id);
        return {
          tasks: [...currentTasks, newTask],
          requireTagsForIds
        };
      }
      return { tasks: currentTasks, requireTagsForIds };
    }

    const isWithinWeek = newTask.date >= startDate && newTask.date <= endDate;
    if (isWithinWeek) {
      requireTagsForIds.push(newTask.id);
      return {
        tasks: [...currentTasks, newTask],
        requireTagsForIds
      };
    }
  }

  return { tasks: currentTasks, requireTagsForIds };
}
