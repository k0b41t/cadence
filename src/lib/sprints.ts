import type { Task } from '../types/kanban';

/** Points done / planned for the tasks in a sprint. */
export function sprintProgress(sprintId: string, tasks: Task[]) {
  const inSprint = tasks.filter((t) => t.sprintId === sprintId);
  const total = inSprint.reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);
  const done = inSprint.filter((t) => t.completed).reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);
  const unestimated = inSprint.filter((t) => !t.storyPoints).length;
  return { count: inSprint.length, total, done, unestimated };
}
