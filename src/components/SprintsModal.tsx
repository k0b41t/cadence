import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import { createSprint, deleteSprint, updateSprint, type SprintInput } from '../lib/kanbanService';
import { LIMITS, type Board, type Sprint, type SprintStatus, type Task } from '../types/kanban';

interface SprintsModalProps {
  uid: string;
  board: Board;
  sprints: Sprint[];
  tasks: Task[];
  canManage: boolean;
  onClose: () => void;
}

const STATUS_LABEL: Record<SprintStatus, string> = {
  planned: 'Planned',
  active: 'Active',
  closed: 'Closed',
};

const STATUS_CLASS: Record<SprintStatus, string> = {
  planned: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  active: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  closed: 'bg-slate-200 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400',
};

const EMPTY_FORM: SprintInput = { name: '', goal: '', startDate: '', endDate: '', status: 'planned' };

/** Points done / planned for the tasks in a sprint. */
export function sprintProgress(sprintId: string, tasks: Task[]) {
  const inSprint = tasks.filter((t) => t.sprintId === sprintId);
  const total = inSprint.reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);
  const done = inSprint.filter((t) => t.completed).reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);
  const unestimated = inSprint.filter((t) => !t.storyPoints).length;
  return { count: inSprint.length, total, done, unestimated };
}

/**
 * Plan time-boxed sprints for a board. Board managers create, edit, start,
 * close and delete sprints; everyone else sees the plan and progress.
 */
export function SprintsModal({ uid, board, sprints, tasks, canManage, onClose }: SprintsModalProps) {
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<SprintInput>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const backlog = useMemo(() => tasks.filter((t) => !t.sprintId || !sprints.some((s) => s.id === t.sprintId)), [tasks, sprints]);

  const startEdit = (sprint: Sprint | null) => {
    setErrorMsg(null);
    if (sprint) {
      setEditingId(sprint.id);
      setForm({ name: sprint.name, goal: sprint.goal, startDate: sprint.startDate, endDate: sprint.endDate, status: sprint.status });
    } else {
      setEditingId('new');
      setForm({ ...EMPTY_FORM, name: `Sprint ${sprints.length + 1}` });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      if (editingId === 'new') {
        await createSprint(uid, board, form);
      } else if (editingId) {
        await updateSprint(board.id, editingId, form);
      }
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save sprint.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (sprint: Sprint) => {
    if (!window.confirm(`Delete "${sprint.name}"? Its tasks move back to the backlog.`)) return;
    setErrorMsg(null);
    try {
      await deleteSprint(board.id, sprint.id, tasks);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete sprint.');
    }
  };

  const inputClass =
    'w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600';

  const renderForm = () => (
    <form onSubmit={handleSave} className="space-y-2.5 p-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>Name</span>
          <input
            className={inputClass}
            value={form.name}
            maxLength={LIMITS.SPRINT_NAME_MAX}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
            autoFocus
          />
        </label>
        <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>Status</span>
          <select className={inputClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as SprintStatus })}>
            <option value="planned">Planned</option>
            <option value="active">Active</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>Start</span>
          <input type="date" className={inputClass} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </label>
        <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span>End</span>
          <input type="date" className={inputClass} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
        </label>
      </div>
      <label className="block space-y-1 text-xs text-slate-600 dark:text-slate-400">
        <span>Sprint goal (what the team commits to deliver)</span>
        <textarea
          className={`${inputClass} min-h-[56px]`}
          value={form.goal}
          maxLength={LIMITS.SPRINT_GOAL_MAX}
          onChange={(e) => setForm({ ...form, goal: e.target.value })}
        />
      </label>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setEditingId(null)}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !form.name.trim()}
          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
        >
          {saving ? 'Saving…' : editingId === 'new' ? 'Create sprint' : 'Save'}
        </button>
      </div>
    </form>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sprints-heading"
        className="w-full max-w-2xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Target className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 id="sprints-heading" className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Sprints · {board.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sprints"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            A sprint is a short, fixed time box (often 1–2 weeks) with a goal. Give each task story points
            (1, 2, 3, 5, 8, 13, 21) for its relative size, then pick a sprint in the task to plan it.
            {!canManage && ' Board managers create and edit sprints.'}
          </p>

          {errorMsg && <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>}

          {canManage && editingId === null && (
            <button
              type="button"
              onClick={() => startEdit(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              New sprint
            </button>
          )}
          {editingId === 'new' && renderForm()}

          {sprints.length === 0 && editingId !== 'new' && (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">No sprints yet.</p>
          )}

          <ul className="space-y-2">
            {sprints.map((sprint) => {
              const p = sprintProgress(sprint.id, tasks);
              const pct = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
              return (
                <li key={sprint.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                  {editingId === sprint.id ? (
                    renderForm()
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{sprint.name}</span>
                            <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${STATUS_CLASS[sprint.status]}`}>
                              {STATUS_LABEL[sprint.status]}
                            </span>
                          </div>
                          {(sprint.startDate || sprint.endDate) && (
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {sprint.startDate || '?'} → {sprint.endDate || '?'}
                            </p>
                          )}
                          {sprint.goal && <p className="text-xs text-slate-600 dark:text-slate-300">{sprint.goal}</p>}
                        </div>
                        {canManage && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEdit(sprint)}
                              aria-label={`Edit ${sprint.name}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-md"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(sprint)}
                              aria-label={`Delete ${sprint.name}`}
                              className="p-1.5 text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {p.done} / {p.total} points done · {p.count} {p.count === 1 ? 'task' : 'tasks'}
                          {p.unestimated > 0 && ` · ${p.unestimated} not estimated`}
                        </p>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Backlog (no sprint): {backlog.length} {backlog.length === 1 ? 'task' : 'tasks'},{' '}
            {backlog.reduce((sum, t) => sum + (t.storyPoints ?? 0), 0)} points
          </p>
        </div>
      </div>
    </div>
  );
}
