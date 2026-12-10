import { useState, type DragEvent } from 'react';
import { AlertOctagon, BellOff, Lock, Check, ChevronDown, Circle, Flag, GitPullRequest, Link2, MessageSquare, ShieldCheck } from 'lucide-react';
import type { Priority, Subtask, Task } from '../types/kanban';
import { blockedReasonLabel, formatBlockDuration, getBlockAge, isTaskBlocked } from '../lib/blocked';

interface TaskCardProps {
  task: Task;
  canEdit: boolean;
  assigneeName?: string;
  reviewerName?: string;
  messageCount?: number;
  subtasks?: Subtask[];
  isDragging: boolean;
  onDragStart: (e: DragEvent<HTMLDivElement>, task: Task) => void;
  onDragEnd: () => void;
  onClick: (task: Task) => void;
  onToggleComplete: (task: Task) => void;
  onToggleSubtask?: (task: Task, subtask: Subtask) => void;
  /** Whether the viewer may tick this item (assigned items have their own rule). Defaults to canEdit. */
  canToggleSubtask?: (task: Task, subtask: Subtask) => boolean;
  /** uid -> display name, to label checklist items assigned to someone. */
  peopleNames?: Record<string, string>;
  /** Unfinished prerequisites ("Waiting on N tasks"), and how many of those are blocked. */
  waiting?: { count: number; blocked: number };
}

const PRIORITY_META: Record<Priority, { label: string; className: string }> = {
  urgent: {
    label: 'Urgent',
    className: 'text-red-600 dark:text-red-400 font-semibold',
  },
  high: {
    label: 'High',
    className: 'text-amber-600 dark:text-amber-400 font-semibold',
  },
  medium: {
    label: 'Medium',
    className: 'text-blue-600 dark:text-blue-400 font-medium',
  },
  low: {
    label: 'Low',
    className: 'text-slate-500 dark:text-slate-400 font-medium',
  },
};

function formatDueDate(dateStr: string): { text: string; isOverdue: boolean } | null {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  const isOverdue = parsed.getTime() < now.getTime();
  const text = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return { text, isOverdue };
}

export function TaskCard({
  task,
  canEdit,
  assigneeName,
  reviewerName,
  messageCount = 0,
  subtasks = [],
  isDragging,
  onDragStart,
  onDragEnd,
  onClick,
  onToggleComplete,
  onToggleSubtask,
  canToggleSubtask,
  peopleNames,
  waiting,
}: TaskCardProps) {
  const [checklistExpanded, setChecklistExpanded] = useState(false);

  const priorityInfo = PRIORITY_META[task.priority] ?? PRIORITY_META.medium;
  const due = formatDueDate(task.dueDate);
  const prLinks = (task.links ?? []).filter((l) => l.kind === 'pr');
  const linkCount = (task.links?.length ?? 0) - prLinks.length;
  const milestoneCount = task.milestones?.length ?? 0;
  const completedSubtasks = subtasks.filter((s) => s.completed).length;

  const metaItems: React.ReactNode[] = [];
  if (due) {
    metaItems.push(
      <span
        key="due"
        className={
          !task.completed && due.isOverdue
            ? 'text-red-600 dark:text-red-400 font-medium'
            : ''
        }
      >
        {!task.completed && due.isOverdue ? `Overdue ${due.text}` : due.text}
      </span>
    );
  }
  if (task.tags.length > 0) {
    metaItems.push(
      <span key="tags" className="truncate max-w-[150px] text-slate-500 dark:text-slate-400">
        {task.tags.join(' / ')}
      </span>
    );
  }
  if (task.storyPoints) {
    metaItems.push(
      <span
        key="points"
        title={`${task.storyPoints} story point${task.storyPoints === 1 ? '' : 's'}`}
        className="inline-flex items-center px-1.5 rounded bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-mono tabular-nums"
      >
        {task.storyPoints} pt{task.storyPoints === 1 ? '' : 's'}
      </span>
    );
  }
  if (prLinks.length > 0) {
    metaItems.push(
      <span
        key="prs"
        title={`Pull request${prLinks.length === 1 ? '' : 's'}: ${prLinks.map((l) => l.label).join(', ')}`}
        className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300"
      >
        <GitPullRequest className="w-3 h-3" />
        <span>{prLinks.length === 1 ? prLinks[0].label : prLinks.length}</span>
      </span>
    );
  }
  if (linkCount > 0) {
    metaItems.push(
      <span
        key="links"
        title={`${linkCount} linked file/repo URL${linkCount === 1 ? '' : 's'}`}
        className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300"
      >
        <Link2 className="w-3 h-3" />
        <span>{linkCount}</span>
      </span>
    );
  }
  if (milestoneCount > 0) {
    metaItems.push(
      <span
        key="milestones"
        title={`${milestoneCount} important date${milestoneCount === 1 ? '' : 's'}`}
        className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300"
      >
        <Flag className="w-3 h-3" />
        <span>{milestoneCount}</span>
      </span>
    );
  }
  if (messageCount > 0) {
    metaItems.push(
      <span
        key="messages"
        className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300"
      >
        <MessageSquare className="w-3 h-3" />
        <span>{messageCount}</span>
      </span>
    );
  }
  if (task.notificationsEnabled === false) {
    metaItems.push(
      <span
        key="muted"
        title="Task notifications muted"
        className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-500"
      >
        <BellOff className="w-3 h-3" />
      </span>
    );
  }

  const isBlocked = isTaskBlocked(task);
  const blockAge = isBlocked ? getBlockAge(task) : null;

  const hasPeopleLines = Boolean(assigneeName || reviewerName || task.reviewed);

  return (
    <div
      draggable={canEdit}
      onDragStart={(e) => {
        if (!canEdit) return;
        onDragStart(e, task);
      }}
      onDragEnd={onDragEnd}
      onClick={() => onClick(task)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick(task);
        }
      }}
      data-blocked={isBlocked ? 'true' : undefined}
      className={`cadence-task-card group bg-white dark:bg-slate-900 border rounded-lg p-3 text-left transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        isBlocked
          ? 'border-red-400 dark:border-red-700 ring-1 ring-red-400/60 dark:ring-red-700/60 bg-red-50/60 dark:bg-red-950/20'
          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
      } ${isDragging ? 'opacity-40 scale-[0.99]' : 'opacity-100'}`}
    >
      {!isBlocked && waiting && waiting.count > 0 && !task.completed && (
        <div
          className="flex items-center gap-1.5 mb-2 text-[11px] font-medium text-amber-700 dark:text-amber-300"
          title="Waiting on prerequisite tasks (planned order, not a wall)"
        >
          <Lock className="w-3 h-3 shrink-0" />
          <span>
            Waiting on {waiting.count} task{waiting.count === 1 ? '' : 's'}
          </span>
          {waiting.blocked > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 text-red-700 dark:text-red-300">
              <AlertOctagon className="w-3 h-3" />
              {waiting.blocked} blocked
            </span>
          )}
        </div>
      )}
      {isBlocked && (
        <div
          className="flex items-center gap-1.5 mb-2 text-[11px] font-semibold text-red-700 dark:text-red-300"
          title={`Blocked: ${blockedReasonLabel(task.blockedReason)}${task.blockedNote ? ` — ${task.blockedNote}` : ''}`}
        >
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-600 text-white uppercase tracking-wide">
            <AlertOctagon className="w-3 h-3" />
            Blocked
          </span>
          <span className="truncate font-medium">{blockedReasonLabel(task.blockedReason)}</span>
          {blockAge?.escalatesAt && (
            <span className={`ml-auto shrink-0 font-mono tabular-nums ${blockAge.escalated ? 'text-red-700 dark:text-red-300' : 'text-red-600/80 dark:text-red-400/80'}`}>
              {formatBlockDuration(blockAge.schoolMs)}
            </span>
          )}
        </div>
      )}
      <div className="flex items-start gap-2.5">
        <div className="flex flex-col items-center gap-2 shrink-0 w-4">
          <button
            type="button"
            disabled={!canEdit}
            aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" complete`}
            onClick={(e) => {
              e.stopPropagation();
              if (canEdit) onToggleComplete(task);
            }}
            className={`mt-0.5 shrink-0 rounded-full transition-colors ${
              task.completed
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
            } disabled:opacity-50 disabled:cursor-default`}
          >
            {task.completed ? (
              <span className="w-4 h-4 rounded-full bg-emerald-600 dark:bg-emerald-500 text-white flex items-center justify-center">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            ) : (
              <Circle className="w-4 h-4" />
            )}
          </button>

          <span
            title={`Priority: ${priorityInfo.label}`}
            className={`[writing-mode:vertical-rl] rotate-180 text-[10px] leading-none tracking-[0.03em] select-none ${priorityInfo.className}`}
          >
            {priorityInfo.label}
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div
              className={`text-sm font-medium leading-snug line-clamp-2 ${
                task.completed
                  ? 'text-slate-400 dark:text-slate-500 line-through'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {task.title}
            </div>

            {subtasks.length > 0 && (
              <button
                type="button"
                aria-expanded={checklistExpanded}
                aria-label={
                  checklistExpanded
                    ? `Collapse checklist items for ${task.title}`
                    : `Expand checklist items for ${task.title}`
                }
                title={`Checklist: ${completedSubtasks}/${subtasks.length}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setChecklistExpanded((prev) => !prev);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                  }
                }}
                className="p-0.5 -mr-1 -mt-0.5 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors shrink-0"
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-150 ${
                    checklistExpanded ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>

          {task.description && (
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
              {task.description}
            </p>
          )}

          {metaItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metaItems.map((item, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5 min-w-0">
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  {item}
                </span>
              ))}
            </div>
          )}

          {hasPeopleLines && (
            <div className="pt-1 border-t border-slate-100 dark:border-slate-800/80 space-y-0.5 text-xs leading-tight">
              {assigneeName && (
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-slate-400 dark:text-slate-500 shrink-0">Assignee:</span>
                  <span className="text-slate-700 dark:text-slate-300 font-medium truncate">
                    {assigneeName}
                  </span>
                </div>
              )}

              {(reviewerName || task.reviewed) && (
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-slate-400 dark:text-slate-500 shrink-0">Reviewer:</span>
                    {reviewerName ? (
                      <span className="text-slate-700 dark:text-slate-300 font-medium truncate">
                        {reviewerName}
                      </span>
                    ) : (
                      <span
                        title="Marked reviewed"
                        className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3 h-3 shrink-0" />
                        <span>Reviewed</span>
                      </span>
                    )}
                  </div>
                  {reviewerName && task.reviewed && (
                    <span
                      title={`Reviewed (Reviewer: ${reviewerName})`}
                      className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium shrink-0 whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      <span>Reviewed</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {checklistExpanded && subtasks.length > 0 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="pt-2 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-1.5"
            >
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Checklist · {completedSubtasks}/{subtasks.length}
              </div>
              <ul className="space-y-1">
                {subtasks.map((sub) => (
                  <li key={sub.id}>
                    <button
                      type="button"
                      disabled={!(canToggleSubtask ? canToggleSubtask(task, sub) : canEdit) || !onToggleSubtask}
                      onClick={(e) => {
                        e.stopPropagation();
                        if ((canToggleSubtask ? canToggleSubtask(task, sub) : canEdit) && onToggleSubtask) {
                          onToggleSubtask(task, sub);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.stopPropagation();
                        }
                      }}
                      className="w-full flex items-center gap-2 text-left text-xs py-0.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:hover:bg-transparent disabled:cursor-default"
                    >
                      {sub.completed ? (
                        <span className="w-3.5 h-3.5 rounded bg-emerald-600 dark:bg-emerald-500 text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      ) : (
                        <span className="w-3.5 h-3.5 rounded border border-slate-300 dark:border-slate-600 shrink-0" />
                      )}
                      <span
                        className={`truncate ${
                          sub.completed
                            ? 'text-slate-400 dark:text-slate-500 line-through'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {sub.title}
                      </span>
                      {sub.assigneeId && peopleNames?.[sub.assigneeId] && !sub.title.includes(peopleNames[sub.assigneeId]) && (
                        <span className="ml-auto shrink-0 max-w-[6rem] truncate text-[10px] text-slate-500 dark:text-slate-400">
                          @{peopleNames[sub.assigneeId]}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
