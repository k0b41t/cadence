import type { ActivityEntry, Board, BlockedReason, Task } from '../types/kanban';
import { BLOCKED_REASONS } from '../types/kanban';

/**
 * Blocked-card helpers. Everything here runs in the browser from task fields and
 * the activity log: the app has no server, so "notifications" and "escalation"
 * are worked out whenever someone has the app open.
 */

/** A block escalates after this many weekday hours (Saturday and Sunday don't count). */
export const BLOCK_ESCALATION_SCHOOL_HOURS = 24;

const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;

function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

/** Milliseconds between two times, leaving out Saturdays and Sundays (local time). */
export function schoolDayMsBetween(startMs: number, endMs: number): number {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  let total = 0;
  let cursor = startMs;
  while (cursor < endMs) {
    const d = new Date(cursor);
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const segmentEnd = Math.min(nextMidnight, endMs);
    if (!isWeekend(d)) total += segmentEnd - cursor;
    cursor = segmentEnd;
  }
  return total;
}

/** The moment a block raised at `startMs` reaches the escalation threshold. */
export function escalationTimeMs(startMs: number, schoolHours = BLOCK_ESCALATION_SCHOOL_HOURS): number {
  let remaining = schoolHours * HOUR_MS;
  let cursor = startMs;
  // Bounded loop: at most a few weeks of days for any sane threshold.
  for (let guard = 0; guard < 400 && remaining > 0; guard += 1) {
    const d = new Date(cursor);
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    if (isWeekend(d)) {
      cursor = nextMidnight;
      continue;
    }
    const available = nextMidnight - cursor;
    if (available >= remaining) return cursor + remaining;
    remaining -= available;
    cursor = nextMidnight;
  }
  return cursor;
}

export function blockedAtMs(task: Pick<Task, 'blockedAt'>): number | null {
  const ms = task.blockedAt?.toMillis?.();
  return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
}

export function isTaskBlocked(task: Pick<Task, 'blocked' | 'completed'>): boolean {
  return task.blocked === true && !task.completed;
}

export interface BlockAge {
  /** Weekday milliseconds the card has been blocked. */
  schoolMs: number;
  escalated: boolean;
  /** When it escalates (or did). Null while the server time is still pending. */
  escalatesAt: number | null;
}

export function getBlockAge(task: Pick<Task, 'blockedAt'>, now = Date.now()): BlockAge {
  const start = blockedAtMs(task);
  if (start === null) return { schoolMs: 0, escalated: false, escalatesAt: null };
  const escalatesAt = escalationTimeMs(start);
  return { schoolMs: schoolDayMsBetween(start, now), escalated: now >= escalatesAt, escalatesAt };
}

/** "45m", "5h", "1d 3h" (days are 24 school-day hours). */
export function formatBlockDuration(ms: number): string {
  if (ms < HOUR_MS) return `${Math.max(1, Math.round(ms / 60000))}m`;
  if (ms < DAY_MS) return `${Math.floor(ms / HOUR_MS)}h`;
  const days = Math.floor(ms / DAY_MS);
  const hours = Math.floor((ms % DAY_MS) / HOUR_MS);
  return hours ? `${days}d ${hours}h` : `${days}d`;
}

export function blockedReasonLabel(reason: string | undefined): string {
  return reason && reason in BLOCKED_REASONS ? BLOCKED_REASONS[reason as BlockedReason] : 'Blocked';
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type BlockedAlertWhy = 'manager' | 'blocker' | 'mention' | 'teacher';

export interface BlockedAlertItem {
  key: string;
  task: Task;
  board: Board;
  why: BlockedAlertWhy[];
  escalated: boolean;
  schoolMs: number;
  /** When this alert became new for the reader (flag raised, or escalation reached). */
  since: number;
}

export interface BlockedAlertContext {
  uid: string;
  isAdmin: boolean;
  /** Boards where the reader is the creator or a Board Manager. */
  managedBoardIds: Set<string>;
  now?: number;
}

/**
 * Blocked cards the reader should hear about:
 * - Board Managers (and the board creator) for every blocked card on their boards,
 * - the named blocker and the assignee of the blocking task,
 * - anyone @mentioned in the block note,
 * - admins (teachers) once a block has escalated.
 * The person who raised the flag is not notified about their own flag.
 */
export function buildBlockedAlerts(
  tasks: Task[],
  boardMap: Map<string, Board>,
  ctx: BlockedAlertContext
): BlockedAlertItem[] {
  const now = ctx.now ?? Date.now();
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const items: BlockedAlertItem[] = [];

  for (const task of tasks) {
    if (!isTaskBlocked(task)) continue;
    const board = boardMap.get(task.boardId);
    if (!board || board.status === 'archived') continue;
    const age = getBlockAge(task, now);
    const why: BlockedAlertWhy[] = [];
    const notFlagger = task.blockedBy !== ctx.uid;

    if (notFlagger && (ctx.managedBoardIds.has(board.id) || board.ownerId === ctx.uid)) why.push('manager');
    const blockerTask = task.blockerTaskId ? taskById.get(task.blockerTaskId) : undefined;
    if (
      notFlagger &&
      (task.blockerUserId === ctx.uid || (blockerTask && blockerTask.assigneeId === ctx.uid))
    ) {
      why.push('blocker');
    }
    if (notFlagger && (task.blockedMentions ?? []).includes(ctx.uid)) why.push('mention');
    if (ctx.isAdmin && age.escalated) why.push('teacher');
    if (why.length === 0) continue;

    const start = blockedAtMs(task) ?? now;
    const since = age.escalated && (why.includes('manager') || why.includes('teacher')) && age.escalatesAt
      ? age.escalatesAt
      : start;
    items.push({
      key: `${task.boardId}_${task.id}_${start}_${age.escalated ? 'esc' : 'new'}`,
      task,
      board,
      why,
      escalated: age.escalated,
      schoolMs: age.schoolMs,
      since,
    });
  }

  items.sort((a, b) => {
    if (a.escalated !== b.escalated) return a.escalated ? -1 : 1;
    return b.schoolMs - a.schoolMs;
  });
  return items;
}

const seenKey = (uid: string) => `cadence:blockedSeenAt:${uid}`;

export function getBlockedSeenAt(uid: string): number {
  try {
    return Number(localStorage.getItem(seenKey(uid)) || 0);
  } catch {
    return 0;
  }
}

export function markBlockedSeen(uid: string): void {
  try {
    localStorage.setItem(seenKey(uid), String(Date.now()));
  } catch {
    // Private mode or storage disabled: the badge just stays.
  }
}

// ---------------------------------------------------------------------------
// Stats (from the activity log's blocked / unblocked entries)
// ---------------------------------------------------------------------------

export interface BlockEpisode {
  taskId: string;
  taskTitle: string;
  reason: string;
  raisedBy: string;
  raisedAt: number;
  resolvedAt: number | null;
  resolvedBy: string;
  resolution: string;
  /** Weekday ms from raised to resolved (or to now while open). */
  schoolMs: number;
}

export interface BlockStats {
  episodes: BlockEpisode[];
  total: number;
  open: number;
  resolved: number;
  medianResolveMs: number | null;
  averageResolveMs: number | null;
  escalatedCount: number;
  byReason: Array<{ reason: string; label: string; count: number }>;
  byPerson: Array<{ name: string; count: number }>;
  repeatTasks: Array<{ taskTitle: string; count: number }>;
}

export function buildBlockEpisodes(entries: ActivityEntry[], now = Date.now()): BlockEpisode[] {
  const openByTask = new Map<string, BlockEpisode>();
  const episodes: BlockEpisode[] = [];
  const sorted = [...entries].sort(
    (a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0)
  );
  for (const e of sorted) {
    const at = e.createdAt?.toMillis?.() ?? now;
    if (e.action === 'blocked') {
      if (openByTask.has(e.taskId)) continue; // re-flag while open: keep the first
      const ep: BlockEpisode = {
        taskId: e.taskId,
        taskTitle: e.taskTitle,
        reason: e.detail,
        raisedBy: e.actorName,
        raisedAt: at,
        resolvedAt: null,
        resolvedBy: '',
        resolution: '',
        schoolMs: 0,
      };
      openByTask.set(e.taskId, ep);
      episodes.push(ep);
    } else if (e.action === 'unblocked') {
      const ep = openByTask.get(e.taskId);
      if (!ep) continue;
      ep.resolvedAt = at;
      ep.resolvedBy = e.actorName;
      ep.resolution = e.detail;
      openByTask.delete(e.taskId);
    }
  }
  for (const ep of episodes) ep.schoolMs = schoolDayMsBetween(ep.raisedAt, ep.resolvedAt ?? now);
  return episodes;
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) map.set(key(item), (map.get(key(item)) ?? 0) + 1);
  return map;
}

export function buildBlockStats(entries: ActivityEntry[], now = Date.now()): BlockStats {
  const episodes = buildBlockEpisodes(entries, now);
  const resolvedEps = episodes.filter((e) => e.resolvedAt !== null);
  const durations = resolvedEps.map((e) => e.schoolMs).sort((a, b) => a - b);
  const median =
    durations.length === 0
      ? null
      : durations.length % 2
        ? durations[(durations.length - 1) / 2]
        : (durations[durations.length / 2 - 1] + durations[durations.length / 2]) / 2;
  const average = durations.length ? durations.reduce((s, d) => s + d, 0) / durations.length : null;
  const limitMs = BLOCK_ESCALATION_SCHOOL_HOURS * HOUR_MS;

  const byReason = Array.from(countBy(episodes, (e) => e.reason || 'other'))
    .map(([reason, count]) => ({ reason, label: blockedReasonLabel(reason), count }))
    .sort((a, b) => b.count - a.count);
  const byPerson = Array.from(countBy(episodes, (e) => e.raisedBy || 'Unknown'))
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const titleById = new Map(episodes.map((e) => [e.taskId, e.taskTitle]));
  const repeatTasks = Array.from(countBy(episodes, (e) => e.taskId))
    .filter(([, count]) => count > 1)
    .map(([taskId, count]) => ({ taskTitle: titleById.get(taskId) ?? taskId, count }))
    .sort((a, b) => b.count - a.count);

  return {
    episodes,
    total: episodes.length,
    open: episodes.length - resolvedEps.length,
    resolved: resolvedEps.length,
    medianResolveMs: median,
    averageResolveMs: average,
    escalatedCount: episodes.filter((e) => e.schoolMs >= limitMs).length,
    byReason,
    byPerson,
    repeatTasks,
  };
}
