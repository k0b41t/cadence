import { useEffect, useMemo, useState } from 'react';
import { History, Search, X } from 'lucide-react';
import { subscribeBoardActivity } from '../lib/kanbanService';
import type { ActivityEntry, Board, BoardMember, Column, Task } from '../types/kanban';
import { blockedReasonLabel } from '../lib/blocked';

interface ActivityModalProps {
  board: Board;
  columns: Column[];
  tasks: Task[];
  members: BoardMember[];
  onOpenTask: (boardId: string, taskId: string) => void;
  onClose: () => void;
}

function timeAgo(entry: ActivityEntry): string {
  if (!entry.createdAt) return 'just now';
  const date = entry.createdAt.toDate();
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/**
 * Board activity log: who created, moved, edited, assigned, reviewed or deleted
 * which task. Lets students (and the teacher) see each person's contribution.
 */
export function ActivityModal({ board, columns, tasks, members, onOpenTask, onClose }: ActivityModalProps) {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [personFilter, setPersonFilter] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeBoardActivity(
      board.id,
      (next) => {
        setEntries(next);
        setLoading(false);
        setError(null);
      },
      (message) => {
        setError(message);
        setLoading(false);
      }
    );
    return unsub;
  }, [board.id]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const columnTitles = useMemo(() => new Map(columns.map((c) => [c.id, c.title])), [columns]);
  const liveTasks = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const memberNames = useMemo(() => new Map(members.map((m) => [m.uid, m.displayName])), [members]);

  const people = useMemo(() => {
    const map = new Map<string, string>();
    entries.forEach((e) => map.set(e.actorId, memberNames.get(e.actorId) || e.actorName));
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [entries, memberNames]);

  const describe = (e: ActivityEntry): string => {
    const person = (uid: string) => (uid ? memberNames.get(uid) || 'a teammate' : 'nobody');
    switch (e.action) {
      case 'created':
        return 'created';
      case 'moved':
        return `moved to ${columnTitles.get(e.detail) ?? 'another column'}:`;
      case 'edited':
        return 'edited';
      case 'completed':
        return 'completed';
      case 'reopened':
        return 'reopened';
      case 'assigned':
        return e.detail ? `assigned ${person(e.detail)} to` : 'unassigned';
      case 'reviewer_set':
        return e.detail ? `asked ${person(e.detail)} to review` : 'removed the reviewer from';
      case 'reviewed':
        return 'approved the review of';
      case 'unreviewed':
        return 'withdrew the review of';
      case 'deleted':
        return 'deleted';
      case 'blocked':
        return `flagged as blocked (${blockedReasonLabel(e.detail).toLowerCase()}):`;
      case 'unblocked':
        return 'unblocked';
      default:
        return 'changed';
    }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (personFilter !== 'all' && e.actorId !== personFilter) return false;
      if (!q) return true;
      const title = liveTasks.get(e.taskId)?.title ?? e.taskTitle;
      return title.toLowerCase().includes(q) || e.actorName.toLowerCase().includes(q);
    });
  }, [entries, personFilter, search, liveTasks]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-heading"
        className="w-full max-w-2xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <History className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 id="activity-heading" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Activity · {board.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center gap-3 shrink-0">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by task or person..."
              aria-label="Search activity"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <select
            value={personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            aria-label="Filter activity by person"
            className="py-1.5 px-2 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">Everyone</option>
            {people.map(([uid, name]) => (
              <option key={uid} value={uid}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-3">
          {loading && <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">Loading activity…</p>}
          {error && <p className="text-xs text-red-600 dark:text-red-400 py-6 text-center">{error}</p>}
          {!loading && !error && visible.length === 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              No activity yet. Changes to tasks on this board will show up here.
            </p>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {visible.map((e) => {
              const live = liveTasks.get(e.taskId);
              const title = live?.title ?? e.taskTitle ?? 'a task';
              const actor = memberNames.get(e.actorId) || e.actorName;
              return (
                <li key={e.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <p className="text-slate-700 dark:text-slate-300 min-w-0">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{actor}</span>{' '}
                    {describe(e)}{' '}
                    {live ? (
                      <button
                        type="button"
                        onClick={() => onOpenTask(board.id, e.taskId)}
                        className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {title}
                      </button>
                    ) : (
                      <span className="font-medium">{title}</span>
                    )}
                    {e.action === 'unblocked' && e.detail && (
                      <span className="block mt-0.5 text-slate-500 dark:text-slate-400">Solved: {e.detail}</span>
                    )}
                  </p>
                  <span className="text-slate-400 dark:text-slate-500 whitespace-nowrap tabular-nums shrink-0">
                    {timeAgo(e)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
