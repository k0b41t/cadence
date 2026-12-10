import { useMemo, useState } from 'react';
import { AlertOctagon, CheckCircle2, Lock, LockOpen, X } from 'lucide-react';
import { updateTaskPrerequisites } from '../lib/kanbanService';
import {
  canAddPrerequisite,
  dependentTasks,
  gateColumn,
  isTaskDone,
  prerequisiteTasks,
  wouldCreateCycle,
} from '../lib/prerequisites';
import type { Board, Column, Task } from '../types/kanban';

interface PrerequisitesPanelProps {
  board: Board;
  task: Task;
  columns: Column[];
  boardTasks: Task[];
  canManage: boolean;
  onOpenTask?: (taskId: string) => void;
}

export function PrerequisitesPanel({ board, task, columns, boardTasks, canManage, onOpenTask }: PrerequisitesPanelProps) {
  const [adding, setAdding] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taskById = useMemo(() => new Map(boardTasks.map((t) => [t.id, t])), [boardTasks]);
  const prereqs = useMemo(() => prerequisiteTasks(task, taskById), [task, taskById]);
  const blocks = useMemo(() => dependentTasks(task.id, boardTasks), [task.id, boardTasks]);
  const pending = prereqs.filter((p) => !isTaskDone(p, columns));
  const gate = gateColumn(board, columns);

  const candidates = useMemo(() => {
    const linked = new Set(task.prerequisiteIds ?? []);
    return boardTasks
      .filter((t) => t.id !== task.id && !linked.has(t.id))
      .map((t) => ({ task: t, loop: wouldCreateCycle(task.id, t.id, taskById) }))
      .sort((a, b) => a.task.title.localeCompare(b.task.title));
  }, [boardTasks, task, taskById]);

  if (!canManage && prereqs.length === 0 && blocks.length === 0) return null;

  const save = async (next: string[]) => {
    setSaving(true);
    setError(null);
    try {
      await updateTaskPrerequisites(board.id, task.id, next);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      setError(
        msg.includes('permission') || msg.includes('insufficient')
          ? 'Only Board Managers can change prerequisites, and only on an active board.'
          : 'Could not save prerequisites.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async () => {
    if (!adding) return;
    if (wouldCreateCycle(task.id, adding, taskById)) {
      setError('That would make a loop: those tasks would wait on each other forever.');
      return;
    }
    // Keep links to deleted tasks out of the saved list.
    const kept = (task.prerequisiteIds ?? []).filter((id) => taskById.has(id));
    await save([...kept, adding]);
    setAdding('');
  };

  const statusChip = (t: Task) => {
    if (isTaskDone(t, columns)) {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3 h-3" /> Done
        </span>
      );
    }
    if (t.blocked) {
      return (
        <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
          <AlertOctagon className="w-3 h-3" /> Blocked
        </span>
      );
    }
    const col = columns.find((c) => c.id === t.columnId);
    return <span className="text-slate-500 dark:text-slate-400">{col?.title ?? 'In progress'}</span>;
  };

  const taskButton = (t: Task) =>
    onOpenTask ? (
      <button
        type="button"
        onClick={() => onOpenTask(t.id)}
        className="truncate text-left font-medium text-blue-700 dark:text-blue-300 hover:underline"
      >
        {t.title}
      </button>
    ) : (
      <span className="truncate font-medium text-slate-800 dark:text-slate-200">{t.title}</span>
    );

  return (
    <section
      aria-labelledby="prereq-heading"
      className={`rounded-lg border p-4 space-y-3 ${
        pending.length > 0
          ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/20'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id="prereq-heading" className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
          {pending.length > 0 ? (
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          ) : (
            <LockOpen className="w-4 h-4 text-slate-400" />
          )}
          {pending.length > 0
            ? `Waiting on ${pending.length} task${pending.length === 1 ? '' : 's'}`
            : 'Prerequisites'}
        </h3>
        {gate && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right">
            Gate: can't enter {gate.title} or later until these are done
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="space-y-1">
        <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Blocked by</div>
        {prereqs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No prerequisites.</p>
        ) : (
          <ul className="space-y-1">
            {prereqs.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-xs">
                {taskButton(p)}
                <span className="ml-auto shrink-0">{statusChip(p)}</span>
                {canManage && (
                  <button
                    type="button"
                    disabled={saving}
                    aria-label={`Remove prerequisite ${p.title}`}
                    onClick={() => void save((task.prerequisiteIds ?? []).filter((id) => id !== p.id && taskById.has(id)))}
                    className="p-0.5 text-slate-400 hover:text-red-600 rounded disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && canAddPrerequisite(task) && (
          <div className="flex gap-2 pt-1">
            <select
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              aria-label="Add a prerequisite task"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="">Add a task this one waits on…</option>
              {candidates.map(({ task: t, loop }) => (
                <option key={t.id} value={t.id} disabled={loop}>
                  {t.title}
                  {loop ? ' (would make a loop)' : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!adding || saving}
              onClick={() => void handleAdd()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              Add
            </button>
          </div>
        )}
      </div>

      {blocks.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Blocks</div>
          <ul className="space-y-1">
            {blocks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-xs">
                {taskButton(t)}
                <span className="ml-auto shrink-0">{statusChip(t)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
