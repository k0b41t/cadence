import type { Subtask, Task } from '../types/kanban';
import { LIMITS } from '../types/kanban';

/**
 * Who may tick a checklist item (mirrors canUpdateSubtask in firestore.rules, r14).
 *
 * - Unassigned items: anyone who can edit tasks (the old behavior).
 * - Items assigned to a member: that member, the parent task's assignee (who collects,
 *   e.g. permission slips) and reviewer (who counts them), or anyone who can assign tasks
 *   (board owner, managers, admins). Other teammates cannot tick it for them.
 */
export function canTickSubtask(
  sub: Pick<Subtask, 'assigneeId'>,
  task: Pick<Task, 'assigneeId' | 'reviewerId'>,
  uid: string,
  perms: { canEditTasks: boolean; canAssignTasks: boolean }
): boolean {
  const assignee = sub.assigneeId ?? '';
  if (!assignee) return perms.canEditTasks;
  return (
    perms.canAssignTasks ||
    assignee === uid ||
    (task.assigneeId ?? '') === uid ||
    (task.reviewerId ?? '') === uid
  );
}

/** "Sign permission slip (Ana)", trimmed to the checklist title limit. */
export function perMemberTitle(base: string, name: string): string {
  const suffix = ` (${name})`;
  const room = LIMITS.SUBTASK_TITLE_MAX - suffix.length;
  if (room < 10) return base.slice(0, LIMITS.SUBTASK_TITLE_MAX);
  return `${base.trim().slice(0, room).trimEnd()}${suffix}`;
}
