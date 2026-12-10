import type { Board, Task } from '../types/kanban';

export interface TaskNotificationItem {
  key: string;
  boardId: string;
  boardTitle: string;
  task: Task;
  kind: 'due' | 'milestone';
  label: string;
  date: string;
  deltaDays: number;
}

function parseDateKeyToUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y || 2026, (m || 1) - 1, d || 1);
}

function diffDays(startKey: string, endKey: string): number {
  return Math.round((parseDateKeyToUtcMs(endKey) - parseDateKeyToUtcMs(startKey)) / 86400000);
}

export function buildTaskNotifications(
  tasks: Task[],
  boardMap: Map<string, Board>,
  todayKey: string,
  leadDays = 7
): TaskNotificationItem[] {
  const items: TaskNotificationItem[] = [];

  for (const task of tasks) {
    if (task.completed || task.notificationsEnabled === false) continue;
    const board = boardMap.get(task.boardId);
    if (!board) continue;

    if (task.dueDate) {
      const delta = diffDays(todayKey, task.dueDate);
      if (delta <= leadDays) {
        items.push({
          key: `${task.id}_due`,
          boardId: task.boardId,
          boardTitle: board.title,
          task,
          kind: 'due',
          label: 'Due date',
          date: task.dueDate,
          deltaDays: delta,
        });
      }
    }

    for (const ms of task.milestones ?? []) {
      const delta = diffDays(todayKey, ms.date);
      if (delta >= 0 && delta <= leadDays) {
        items.push({
          key: `${task.id}_ms_${ms.id}`,
          boardId: task.boardId,
          boardTitle: board.title,
          task,
          kind: 'milestone',
          label: ms.title,
          date: ms.date,
          deltaDays: delta,
        });
      }
    }
  }

  items.sort((a, b) => {
    if (a.deltaDays !== b.deltaDays) return a.deltaDays - b.deltaDays;
    return a.task.title.localeCompare(b.task.title);
  });

  return items;
}
