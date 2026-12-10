import { useMemo, useState, type ReactNode } from 'react';
import { AlertOctagon, ChevronDown } from 'lucide-react';
import type { Task } from '../types/kanban';
import { blockedReasonLabel, formatBlockDuration, getBlockAge, isTaskBlocked } from '../lib/blocked';

interface BlockedStripProps {
  tasks: Task[];
  assigneeNames: Record<string, string>;
  now: number;
  onOpenTask: (task: Task) => void;
  /** Extra controls on the right of the header (e.g. a stats button). */
  actions?: ReactNode;
}

/**
 * Standup view: every blocked card on the board, its owner and how long it has
 * been stuck (weekday time), oldest first. Run standup from this list.
 */
export function BlockedStrip({ tasks, assigneeNames, now, onOpenTask, actions }: BlockedStripProps) {
  const [open, setOpen] = useState(true);
  const blocked = useMemo(
    () =>
      tasks
        .filter(isTaskBlocked)
        .map((task) => ({ task, age: getBlockAge(task, now) }))
        .sort((a, b) => b.age.schoolMs - a.age.schoolMs),
    [tasks, now]
  );

  if (blocked.length === 0) return null;
  const escalated = blocked.filter((b) => b.age.escalated).length;

  return (
    <section
      aria-label="Blocked cards"
      className="mx-4 sm:mx-6 mt-3 border border-red-300 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 rounded-lg"
    >
      <div className="flex items-center justify-between gap-3 px-3.5 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-2 text-xs font-semibold text-red-800 dark:text-red-200"
        >
          <AlertOctagon className="w-4 h-4" />
          <span>
            Blocked · {blocked.length}
            {escalated > 0 && <span className="font-normal"> ({escalated} escalated)</span>}
          </span>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {actions}
      </div>
      {open && (
        <ul className="flex gap-2 overflow-x-auto px-3.5 pb-2.5">
          {blocked.map(({ task, age }) => (
            <li key={task.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onOpenTask(task)}
                title={task.blockedNote}
                className={`w-60 text-left px-3 py-2 rounded-md border bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-slate-800 transition-colors ${
                  age.escalated ? 'border-red-500 dark:border-red-600' : 'border-red-200 dark:border-red-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{task.title}</span>
                  <span
                    className={`ml-auto shrink-0 text-[11px] font-mono tabular-nums ${
                      age.escalated ? 'font-semibold text-red-700 dark:text-red-300' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {age.escalatesAt ? formatBlockDuration(age.schoolMs) : 'now'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {task.assigneeId ? assigneeNames[task.assigneeId] ?? 'Former member' : 'Unassigned'} ·{' '}
                  {blockedReasonLabel(task.blockedReason)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
