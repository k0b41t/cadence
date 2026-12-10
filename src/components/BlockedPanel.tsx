import { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, CheckCircle2, Pencil } from 'lucide-react';
import { clearTaskBlocked, setTaskBlocked } from '../lib/kanbanService';
import { blockedReasonLabel, formatBlockDuration, getBlockAge, BLOCK_ESCALATION_SCHOOL_HOURS } from '../lib/blocked';
import { extractMentionUids, splitMentions, type MentionPerson } from '../lib/mentions';
import { BLOCKED_REASONS, LIMITS, type BlockedReason, type Task } from '../types/kanban';

interface BlockedPanelProps {
  uid: string;
  task: Task;
  /** Other tasks on the same board (for "waiting on task"). */
  boardTasks: Task[];
  people: MentionPerson[];
  canFlag: boolean;
}

function useNow(intervalMs = 60000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

const inputClass =
  'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-600 disabled:opacity-60';

function errorText(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  const lower = err.message.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'Permission denied. Only the assignee, editors and Board Managers can change the blocked flag on an active board.';
  }
  return err.message.startsWith('{') ? fallback : err.message;
}

export function BlockedPanel({ uid, task, boardTasks, people, canFlag }: BlockedPanelProps) {
  const now = useNow();
  const blocked = task.blocked === true;
  const [mode, setMode] = useState<'view' | 'flag' | 'unblock'>('view');
  const [reason, setReason] = useState<BlockedReason | ''>('');
  const [note, setNote] = useState('');
  const [blockerUserId, setBlockerUserId] = useState('');
  const [blockerTaskId, setBlockerTaskId] = useState('');
  const [resolution, setResolution] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Leave the form if someone else changes the flag meanwhile.
  useEffect(() => {
    setMode('view');
    setError(null);
  }, [task.id, blocked]);

  const nameOf = useMemo(() => {
    const map = new Map(people.map((p) => [p.uid, p.name]));
    return (id: string | undefined) => (id ? map.get(id) ?? 'a former member' : '');
  }, [people]);
  const otherTasks = useMemo(
    () =>
      boardTasks
        .filter((t) => t.id !== task.id && !t.completed)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [boardTasks, task.id]
  );
  const blockerTask = task.blockerTaskId ? boardTasks.find((t) => t.id === task.blockerTaskId) : undefined;
  const age = getBlockAge(task, now);

  const startFlag = () => {
    setReason(blocked ? ((task.blockedReason as BlockedReason) || '') : '');
    setNote(blocked ? task.blockedNote ?? '' : '');
    setBlockerUserId(blocked ? task.blockerUserId ?? '' : '');
    setBlockerTaskId(blocked ? task.blockerTaskId ?? '' : '');
    setError(null);
    setMode('flag');
  };

  const handleFlag = async () => {
    if (!reason) {
      setError('Pick a reason.');
      return;
    }
    if (!note.trim()) {
      setError('Add a short note so your team knows what you need.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await setTaskBlocked(task, uid, {
        reason,
        note,
        blockerUserId,
        blockerTaskId,
        mentions: extractMentionUids(note, people).filter((id) => id !== uid),
      });
      setMode('view');
    } catch (err) {
      setError(errorText(err, 'Could not save the blocked flag.'));
    } finally {
      setSaving(false);
    }
  };

  const handleUnblock = async () => {
    if (!resolution.trim()) {
      setError('Add one line on how it was solved.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await clearTaskBlocked(task, resolution);
      setResolution('');
      setMode('view');
    } catch (err) {
      setError(errorText(err, 'Could not clear the blocked flag.'));
    } finally {
      setSaving(false);
    }
  };

  if (!blocked && mode !== 'flag') {
    if (!canFlag || task.completed) return null;
    return (
      <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
        <p className="text-xs text-slate-600 dark:text-slate-400">Hit a wall? Flag it now so it comes up at standup.</p>
        <button
          type="button"
          onClick={startFlag}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-md hover:bg-red-100 dark:hover:bg-red-950/70 whitespace-nowrap"
        >
          <AlertOctagon className="w-3.5 h-3.5" />
          Flag as blocked
        </button>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="blocked-panel-heading"
      className="border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 rounded-lg p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <h3
          id="blocked-panel-heading"
          className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-200"
        >
          <AlertOctagon className="w-4 h-4 shrink-0" />
          {mode === 'flag' && !blocked ? 'Flag as blocked' : 'Blocked'}
          {blocked && (
            <span className="text-xs font-normal text-red-700 dark:text-red-300">
              {blockedReasonLabel(task.blockedReason)} · {age.escalatesAt ? formatBlockDuration(age.schoolMs) : 'just now'}
            </span>
          )}
        </h3>
        {blocked && age.escalated && (
          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-red-600 text-white">
            Escalated
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {blocked && mode === 'view' && (
        <>
          <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
            {splitMentions(task.blockedNote ?? '', people.map((p) => p.name)).map((seg, i) =>
              seg.mention ? (
                <span key={i} className="font-semibold text-blue-700 dark:text-blue-300">
                  {seg.text}
                </span>
              ) : (
                <span key={i}>{seg.text}</span>
              )
            )}
          </p>
          <dl className="text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
            <div>
              <dt className="inline">Flagged by </dt>
              <dd className="inline font-medium text-slate-800 dark:text-slate-200">
                {task.blockedBy === uid ? 'you' : nameOf(task.blockedBy)}
              </dd>
            </div>
            {task.blockerUserId && (
              <div>
                <dt className="inline">Waiting on </dt>
                <dd className="inline font-medium text-slate-800 dark:text-slate-200">{nameOf(task.blockerUserId)}</dd>
              </div>
            )}
            {task.blockerTaskId && (
              <div>
                <dt className="inline">Waiting on task </dt>
                <dd className="inline font-medium text-slate-800 dark:text-slate-200">
                  {blockerTask ? blockerTask.title : 'a deleted task'}
                </dd>
              </div>
            )}
            {!age.escalated && age.escalatesAt && (
              <div>
                Escalates to the teacher after {BLOCK_ESCALATION_SCHOOL_HOURS} weekday hours (
                {new Date(age.escalatesAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}).
              </div>
            )}
          </dl>
          {canFlag && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setResolution('');
                  setError(null);
                  setMode('unblock');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark unblocked
              </button>
              <button
                type="button"
                onClick={startFlag}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </button>
            </div>
          )}
        </>
      )}

      {mode === 'unblock' && (
        <div className="space-y-2">
          <label htmlFor="unblock-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            How was it solved? (goes in the activity log)
          </label>
          <input
            id="unblock-note"
            type="text"
            autoFocus
            maxLength={LIMITS.UNBLOCK_NOTE_MAX}
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleUnblock();
              }
            }}
            placeholder="e.g. Sam shared the API keys in chat"
            className={inputClass}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleUnblock()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Unblock'}
            </button>
            <button
              type="button"
              onClick={() => setMode('view')}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {mode === 'flag' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="blocked-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reason
              </label>
              <select
                id="blocked-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value as BlockedReason | '')}
                className={inputClass}
              >
                <option value="">Pick a reason…</option>
                {(Object.keys(BLOCKED_REASONS) as BlockedReason[]).map((key) => (
                  <option key={key} value={key}>
                    {BLOCKED_REASONS[key]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="blocked-person" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Waiting on a person (optional)
              </label>
              <select
                id="blocked-person"
                value={blockerUserId}
                onChange={(e) => setBlockerUserId(e.target.value)}
                className={inputClass}
              >
                <option value="">Nobody in particular</option>
                {people
                  .filter((p) => p.uid !== uid)
                  .map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor="blocked-task" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Waiting on a task (optional)
            </label>
            <select
              id="blocked-task"
              value={blockerTaskId}
              onChange={(e) => setBlockerTaskId(e.target.value)}
              className={inputClass}
            >
              <option value="">No task</option>
              {otherTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="blocked-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              What's blocking you? Type @Name to notify a teammate.
            </label>
            <textarea
              id="blocked-note"
              rows={3}
              maxLength={LIMITS.BLOCKED_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Can't test login until the database is set up"
              className={inputClass}
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Your Board Manager is notified right away. So are the person you're waiting on, the owner of the task you're
              waiting on, and anyone you @mention.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFlag()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md disabled:opacity-50"
            >
              {saving ? 'Saving…' : blocked ? 'Save changes' : 'Flag as blocked'}
            </button>
            <button
              type="button"
              onClick={() => setMode('view')}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
