import { useEffect, useMemo, useState } from 'react';
import { BarChart3, X } from 'lucide-react';
import { fetchBlockHistory } from '../lib/kanbanService';
import { blockedReasonLabel, buildBlockStats, formatBlockDuration, BLOCK_ESCALATION_SCHOOL_HOURS } from '../lib/blocked';
import type { ActivityEntry, Board } from '../types/kanban';

interface BlockStatsModalProps {
  board: Board;
  onClose: () => void;
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="px-3.5 py-3 border border-slate-200 dark:border-slate-800 rounded-lg">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</div>}
    </div>
  );
}

function CountList({ title, rows }: { title: string; rows: Array<{ label: string; count: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">None yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.label} className="text-xs">
              <div className="flex justify-between gap-2 text-slate-700 dark:text-slate-300">
                <span className="truncate">{r.label}</span>
                <span className="tabular-nums font-medium">{r.count}</span>
              </div>
              <div className="h-1.5 mt-0.5 rounded bg-slate-100 dark:bg-slate-800">
                <div className="h-1.5 rounded bg-red-500" style={{ width: `${(r.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How often this board's team gets blocked and how fast it recovers (for retros and grading). */
export function BlockStatsModal({ board, onClose }: BlockStatsModalProps) {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    fetchBlockHistory(board.id)
      .then((rows) => !cancelled && setEntries(rows))
      .catch(() => !cancelled && setError('Block history is unavailable right now.'));
    return () => {
      cancelled = true;
    };
  }, [board.id]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const stats = useMemo(() => (entries ? buildBlockStats(entries, now) : null), [entries, now]);
  const recent = useMemo(() => (stats ? [...stats.episodes].reverse().slice(0, 25) : []), [stats]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="block-stats-heading"
        className="w-full max-w-3xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BarChart3 className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <h2 id="block-stats-heading" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Block stats · {board.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close block stats"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          {!error && !stats && <p className="text-xs text-slate-500 dark:text-slate-400">Loading…</p>}
          {stats && stats.total === 0 && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No cards on this board have been flagged as blocked yet.
            </p>
          )}
          {stats && stats.total > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Tile label="Times blocked" value={String(stats.total)} />
                <Tile label="Blocked now" value={String(stats.open)} />
                <Tile
                  label="Median time to unblock"
                  value={stats.medianResolveMs === null ? '–' : formatBlockDuration(stats.medianResolveMs)}
                  hint={
                    stats.averageResolveMs === null ? undefined : `Average ${formatBlockDuration(stats.averageResolveMs)}`
                  }
                />
                <Tile
                  label={`Stuck ${BLOCK_ESCALATION_SCHOOL_HOURS}h+`}
                  value={String(stats.escalatedCount)}
                  hint="Escalated to the teacher"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Times count weekday hours only. Built from the board's activity log.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                <CountList title="By reason" rows={stats.byReason.map((r) => ({ label: r.label, count: r.count }))} />
                <CountList title="Flagged by" rows={stats.byPerson.map((r) => ({ label: r.name, count: r.count }))} />
                <CountList
                  title="Blocked more than once"
                  rows={stats.repeatTasks.map((r) => ({ label: r.taskTitle, count: r.count }))}
                />
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Recent blocks</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500 dark:text-slate-400">
                        <th className="py-1.5 pr-3 font-medium">Task</th>
                        <th className="py-1.5 pr-3 font-medium">Reason</th>
                        <th className="py-1.5 pr-3 font-medium">Flagged by</th>
                        <th className="py-1.5 pr-3 font-medium">Stuck</th>
                        <th className="py-1.5 font-medium">How it was solved</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                      {recent.map((ep) => (
                        <tr key={`${ep.taskId}_${ep.raisedAt}`}>
                          <td className="py-1.5 pr-3 max-w-[180px] truncate">{ep.taskTitle}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap">{blockedReasonLabel(ep.reason)}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap">{ep.raisedBy}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums">
                            {formatBlockDuration(ep.schoolMs)}
                            {ep.resolvedAt === null && <span className="text-red-600 dark:text-red-400"> (open)</span>}
                          </td>
                          <td className="py-1.5 text-slate-600 dark:text-slate-400">{ep.resolution || '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
