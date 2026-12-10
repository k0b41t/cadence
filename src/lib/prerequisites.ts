import type { Board, Column, Task } from '../types/kanban';
import { LIMITS } from '../types/kanban';

/**
 * Prerequisite ("blocked by") links between tasks on one board.
 *
 * task.prerequisiteIds lists the tasks that must be done first. "Blocks" is the
 * reverse view, worked out here. A prerequisite counts as done when it is marked
 * complete or sits in the board's last column. Links to deleted tasks are ignored.
 *
 * The board's gate column (board.prereqGateColumnId) is strict: a task with
 * unfinished prerequisites cannot move into the gate column or any column after it.
 * Board Managers, the board creator and admins can override it. The rules enforce
 * it too, using board.prereqGatedColumnIds (see computeGatedColumnIds), and they
 * refuse self links and two-task loops; longer loops are refused here.
 */

export function sortedColumns(columns: Column[]): Column[] {
  return [...columns].sort((a, b) => a.position - b.position);
}

export function isTaskDone(task: Task, columns: Column[]): boolean {
  if (task.completed) return true;
  const ordered = sortedColumns(columns);
  const last = ordered[ordered.length - 1];
  return Boolean(last && task.columnId === last.id);
}

export function prerequisiteTasks(task: Task, taskById: Map<string, Task>): Task[] {
  return (task.prerequisiteIds ?? [])
    .map((id) => taskById.get(id))
    .filter((t): t is Task => Boolean(t));
}

/** Prerequisites of `task` that are not done yet. */
export function pendingPrerequisites(task: Task, taskById: Map<string, Task>, columns: Column[]): Task[] {
  return prerequisiteTasks(task, taskById).filter((t) => !isTaskDone(t, columns));
}

/** Tasks that list `taskId` as a prerequisite ("Blocks"). */
export function dependentTasks(taskId: string, tasks: Task[]): Task[] {
  return tasks.filter((t) => (t.prerequisiteIds ?? []).includes(taskId));
}

/** True if making `prereqId` a prerequisite of `taskId` would close a loop. */
export function wouldCreateCycle(taskId: string, prereqId: string, taskById: Map<string, Task>): boolean {
  if (taskId === prereqId) return true;
  const stack = [prereqId];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const next of taskById.get(id)?.prerequisiteIds ?? []) stack.push(next);
  }
  return false;
}

export function canAddPrerequisite(task: Task): boolean {
  return (task.prerequisiteIds?.length ?? 0) < LIMITS.TASK_PREREQS_MAX;
}

/** The gate column and every column after it, in board order ([] = no gate). */
export function computeGatedColumnIds(gateColumnId: string | undefined, columns: Column[]): string[] {
  if (!gateColumnId) return [];
  const ordered = sortedColumns(columns);
  const idx = ordered.findIndex((c) => c.id === gateColumnId);
  return idx === -1 ? [] : ordered.slice(idx).map((c) => c.id);
}

/** True when the board's stored gate list no longer matches its columns. */
export function isGateListStale(board: Pick<Board, 'prereqGateColumnId' | 'prereqGatedColumnIds'>, columns: Column[]): boolean {
  if (columns.length === 0) return false;
  const gateId = board.prereqGateColumnId ?? '';
  const expected = computeGatedColumnIds(gateId, columns);
  const stored = board.prereqGatedColumnIds ?? [];
  if (gateId && expected.length === 0) return true; // gate column was deleted
  return expected.join(',') !== stored.join(',');
}

export function gateColumn(board: Pick<Board, 'prereqGateColumnId'>, columns: Column[]): Column | null {
  if (!board.prereqGateColumnId) return null;
  return columns.find((c) => c.id === board.prereqGateColumnId) ?? null;
}

/** True if `columnId` is the gate column or comes after it. */
export function isColumnPastGate(columnId: string, gate: Column | null, columns: Column[]): boolean {
  if (!gate) return false;
  const target = columns.find((c) => c.id === columnId);
  return Boolean(target && target.position >= gate.position);
}

export interface GateCheck {
  allowed: boolean;
  gate: Column | null;
  waitingOn: Task[];
}

/** Whether `task` may move into `targetColumnId` (ignoring overrides). */
export function checkPrereqGate(
  task: Task,
  targetColumnId: string,
  board: Pick<Board, 'prereqGateColumnId'>,
  columns: Column[],
  taskById: Map<string, Task>
): GateCheck {
  const gate = gateColumn(board, columns);
  if (!gate || targetColumnId === task.columnId || !isColumnPastGate(targetColumnId, gate, columns)) {
    return { allowed: true, gate, waitingOn: [] };
  }
  const waitingOn = pendingPrerequisites(task, taskById, columns);
  return { allowed: waitingOn.length === 0, gate, waitingOn };
}

export interface WaitingState {
  /** Unfinished prerequisites. */
  waitingOn: Task[];
  /** Unfinished prerequisites that are themselves flagged as blocked. */
  blockedUpstream: Task[];
}

export function getWaitingState(task: Task, taskById: Map<string, Task>, columns: Column[]): WaitingState {
  const waitingOn = task.completed ? [] : pendingPrerequisites(task, taskById, columns);
  return { waitingOn, blockedUpstream: waitingOn.filter((t) => t.blocked === true) };
}

// ---------------------------------------------------------------------------
// "Unlocked" notices for task owners
// ---------------------------------------------------------------------------

export interface UnlockedItem {
  key: string;
  task: Task;
  board: Board;
}

/**
 * Tasks assigned to `uid` whose prerequisites are now all done but that have not
 * yet entered the gate column (or, with no gate, are still in the first column).
 * Works across boards; `columnsByBoard` may be missing a board, in which case a
 * prerequisite only counts as done when it is marked complete.
 */
export function buildUnlockedItems(
  tasks: Task[],
  boardMap: Map<string, Board>,
  uid: string,
  columnsByBoard: Map<string, Column[]>
): UnlockedItem[] {
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const items: UnlockedItem[] = [];
  for (const task of tasks) {
    if (task.completed || task.assigneeId !== uid) continue;
    const prereqs = prerequisiteTasks(task, taskById);
    if (prereqs.length === 0) continue;
    const board = boardMap.get(task.boardId);
    if (!board || board.status === 'archived') continue;
    const columns = columnsByBoard.get(task.boardId) ?? [];
    if (!prereqs.every((p) => isTaskDone(p, columns))) continue;
    const gate = gateColumn(board, columns);
    if (gate && isColumnPastGate(task.columnId, gate, columns)) continue;
    if (!gate && columns.length > 0 && sortedColumns(columns)[0].id !== task.columnId) continue;
    items.push({ key: `${task.id}_${[...prereqs.map((p) => p.id)].sort().join('.')}`, task, board });
  }
  return items;
}

const unlockSeenKey = (uid: string) => `cadence:unlockedSeen:${uid}`;

export function getSeenUnlockKeys(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(unlockSeenKey(uid));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function markUnlocksSeen(uid: string, keys: string[]): void {
  try {
    const merged = Array.from(new Set([...getSeenUnlockKeys(uid), ...keys])).slice(-300);
    localStorage.setItem(unlockSeenKey(uid), JSON.stringify(merged));
  } catch {
    // Storage disabled: the notice just stays.
  }
}
