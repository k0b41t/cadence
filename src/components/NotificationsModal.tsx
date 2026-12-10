import { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, AtSign, LockOpen, Bell, BellOff, CalendarClock, Flag, ListChecks, X } from 'lucide-react';
import { getTodayDateKey, toggleTaskNotifications } from '../lib/kanbanService';
import type { Board, Task, TaskMessage, UserNotification } from '../types/kanban';
import { markMentionsSeen, mentionsOf } from '../lib/mentions';
import { markUnlocksSeen, type UnlockedItem } from '../lib/prerequisites';
import { blockedReasonLabel, formatBlockDuration, markBlockedSeen, type BlockedAlertItem, type BlockedAlertWhy } from '../lib/blocked';

const WHY_LABELS: Record<BlockedAlertWhy, string> = {
  manager: 'You manage this board',
  blocker: "It's waiting on you",
  mention: 'You were @mentioned',
  teacher: 'Teacher alert',
};

// Kept here too so existing imports from this file keep working.
export { buildTaskNotifications, type TaskNotificationItem } from '../lib/notifications';
import { buildTaskNotifications } from '../lib/notifications';

interface NotificationsModalProps {
  uid: string;
  isAdmin: boolean;
  boards: Board[];
  activeBoard: Board | null;
  activeBoardCanEdit?: boolean;
  allTasks: Task[];
  allMessages?: TaskMessage[];
  /** My inbox: checklist items teammates assigned to me. */
  checklistNotes?: UserNotification[];
  onDismissNote?: (id: string) => void;
  blockedAlerts?: BlockedAlertItem[];
  /** My tasks whose prerequisites are all done. */
  unlockedItems?: UnlockedItem[];
  initialTab?: 'alerts' | 'mentions' | 'blocked';
  onOpenTask: (boardId: string, taskId: string, focusChat?: boolean) => void;
  onClose: () => void;
}

function formatUrgencyText(deltaDays: number, kind: 'due' | 'milestone'): string {
  if (deltaDays < 0) {
    const overdue = Math.abs(deltaDays);
    return `Overdue ${overdue}d`;
  }
  if (deltaDays === 0) return kind === 'due' ? 'Due today' : 'Today';
  if (deltaDays === 1) return 'Tomorrow';
  return `In ${deltaDays} days`;
}

export function NotificationsModal({
  uid,
  isAdmin,
  boards,
  activeBoard,
  activeBoardCanEdit = false,
  allTasks,
  allMessages = [],
  checklistNotes = [],
  onDismissNote,
  blockedAlerts = [],
  unlockedItems = [],
  initialTab = 'alerts',
  onOpenTask,
  onClose,
}: NotificationsModalProps) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [leadDays, setLeadDays] = useState<3 | 7 | 14>(7);
  const [tab, setTab] = useState<'alerts' | 'mentions' | 'blocked' | 'muted'>(initialTab);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const boardMap = useMemo(() => {
    const map = new Map<string, Board>();
    boards.forEach((b) => map.set(b.id, b));
    return map;
  }, [boards]);

  const scopedTasks = useMemo(() => {
    if (scope === 'current' && activeBoard) {
      return allTasks.filter((t) => t.boardId === activeBoard.id);
    }
    return allTasks;
  }, [scope, activeBoard, allTasks]);

  const alerts = useMemo(
    () => buildTaskNotifications(scopedTasks, boardMap, todayKey, leadDays),
    [scopedTasks, boardMap, todayKey, leadDays]
  );

  const mentions = useMemo(() => {
    const mine = mentionsOf(allMessages, uid);
    return scope === 'current' && activeBoard ? mine.filter((m) => m.boardId === activeBoard.id) : mine;
  }, [allMessages, uid, scope, activeBoard]);

  const notes = useMemo(
    () => (scope === 'current' && activeBoard ? checklistNotes.filter((n) => n.boardId === activeBoard.id) : checklistNotes),
    [checklistNotes, scope, activeBoard]
  );

  // Chat mentions and checklist assignments, newest first.
  const mentionFeed = useMemo(() => {
    const feed: Array<{ at: number; msg?: TaskMessage; note?: UserNotification }> = [
      ...mentions.map((msg) => ({ at: msg.createdAt?.toMillis?.() ?? Date.now(), msg })),
      ...notes.map((note) => ({ at: note.createdAt?.toMillis?.() ?? Date.now(), note })),
    ];
    return feed.sort((a, b) => b.at - a.at);
  }, [mentions, notes]);

  useEffect(() => {
    if (tab === 'mentions') markMentionsSeen(uid);
    if (tab === 'blocked') {
      markBlockedSeen(uid);
      markUnlocksSeen(uid, unlockedItems.map((u) => u.key));
    }
  }, [tab, uid, unlockedItems]);

  const unlocked = useMemo(
    () => (scope === 'current' && activeBoard ? unlockedItems.filter((u) => u.board.id === activeBoard.id) : unlockedItems),
    [unlockedItems, scope, activeBoard]
  );

  const blocked = useMemo(
    () => (scope === 'current' && activeBoard ? blockedAlerts.filter((b) => b.board.id === activeBoard.id) : blockedAlerts),
    [blockedAlerts, scope, activeBoard]
  );

  const mutedTasks = useMemo(() => {
    return scopedTasks
      .filter((t) => !t.completed && t.notificationsEnabled === false)
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [scopedTasks]);

  const canQuickToggleBoard = (boardId: string) => {
    const b = boardMap.get(boardId);
    if (!b) return false;
    if (isAdmin) return true;
    if (activeBoard && b.id === activeBoard.id && activeBoardCanEdit) return true;
    return b.status === 'active' && b.ownerId === uid;
  };

  const handleToggleMute = async (task: Task, nextEnabled: boolean) => {
    if (togglingId) return;
    setTogglingId(task.id);
    try {
      await toggleTaskNotifications(task.boardId, task.id, nextEnabled);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-modal-heading"
        className="w-full max-w-2xl max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h2
              id="notifications-modal-heading"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              Notifications
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div
            role="tablist"
            aria-label="Notification filter"
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'alerts'}
              onClick={() => setTab('alerts')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                tab === 'alerts'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Upcoming · {alerts.length}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'mentions'}
              onClick={() => setTab('mentions')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                tab === 'mentions'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Mentions · {mentionFeed.length}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'blocked'}
              onClick={() => setTab('blocked')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                tab === 'blocked'
                  ? 'bg-white dark:bg-slate-800 text-red-700 dark:text-red-300 font-semibold'
                  : blocked.length > 0
                    ? 'text-red-700 dark:text-red-400 hover:text-red-900 dark:hover:text-red-200'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Blocked · {blocked.length + unlocked.length}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'muted'}
              onClick={() => setTab('muted')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                tab === 'muted'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Muted · {mutedTasks.length}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'alerts' && (
              <div
                role="group"
                aria-label="Notification lead window"
                className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {([3, 7, 14] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setLeadDays(days)}
                    className={`px-2 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      leadDays === days
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {days}d
                  </button>
                ))}
              </div>
            )}

            {activeBoard && boards.length > 1 && (
              <div
                role="group"
                aria-label="Board scope"
                className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    scope === 'all'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  All Boards
                </button>
                <button
                  type="button"
                  onClick={() => setScope('current')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    scope === 'current'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Current Board
                </button>
              </div>
            )}
          </div>
        </div>

        {/* List Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {tab === 'blocked' ? (
            blocked.length === 0 && unlocked.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Nothing blocked that needs you</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Blocked cards show up here for Board Managers, the person or task they wait on, and anyone @mentioned.
                </p>
              </div>
            ) : (
              [
                ...unlocked.map((u) => (
                  <button
                    key={`unlocked_${u.key}`}
                    type="button"
                    onClick={() => onOpenTask(u.board.id, u.task.id)}
                    className="w-full px-6 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors space-y-1 focus:outline-none"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <LockOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{u.task.title}</span>
                      <span className="ml-auto shrink-0 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Unlocked</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Its prerequisites are done, so you can start it · {u.board.title}
                    </p>
                  </button>
                )),
                ...blocked.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onOpenTask(item.board.id, item.task.id)}
                  className="w-full px-6 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors space-y-1 focus:outline-none"
                >
                  <div className="flex items-center gap-2 text-xs">
                    <AlertOctagon className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{item.task.title}</span>
                    {item.escalated && (
                      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-red-600 text-white">
                        Escalated
                      </span>
                    )}
                    <span className="ml-auto shrink-0 font-mono tabular-nums text-red-700 dark:text-red-300">
                      {formatBlockDuration(item.schoolMs)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 break-words">
                    <span className="font-medium">{blockedReasonLabel(item.task.blockedReason)}:</span> {item.task.blockedNote}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.why.map((w) => WHY_LABELS[w]).join(' · ')} · {item.board.title}
                  </p>
                </button>
                )),
              ]
            )
          ) : tab === 'mentions' ? (
            mentionFeed.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No mentions in the last 14 days</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  When a teammate writes @your name in a task chat or gives you a checklist item, it shows up here.
                </p>
              </div>
            ) : (
              mentionFeed.map(({ msg, note }) =>
                note ? (
                <div
                  key={`note_${note.id}`}
                  className="flex items-start gap-2 px-6 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenTask(note.boardId, note.taskId)}
                    className="flex-1 min-w-0 text-left space-y-1 focus:outline-none"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <ListChecks className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{note.actorName}</span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        gave you a checklist item in {note.taskTitle} · {boardMap.get(note.boardId)?.title ?? 'a board'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 break-words">☐ {note.itemTitle}</p>
                  </button>
                  {onDismissNote && (
                    <button
                      type="button"
                      aria-label="Dismiss"
                      title="Dismiss"
                      onClick={() => onDismissNote(note.id)}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                ) : msg ? (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => onOpenTask(msg.boardId, msg.taskId, true)}
                  className="w-full px-6 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors space-y-1 focus:outline-none"
                >
                  <div className="flex items-center gap-2 text-xs">
                    <AtSign className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{msg.senderName}</span>
                    <span className="text-slate-500 dark:text-slate-400 truncate">
                      in {msg.taskTitle} · {boardMap.get(msg.boardId)?.title ?? 'a board'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 break-words">{msg.text}</p>
                </button>
                ) : null
              )
            )
          ) : tab === 'alerts' ? (
            alerts.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No upcoming due dates or milestones
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Incomplete tasks with notifications enabled due within {leadDays} days will appear here.
                </p>
              </div>
            ) : (
              alerts.map((item) => {
                const isOverdue = item.deltaDays < 0;
                const isToday = item.deltaDays === 0;
                const urgencyClass = isOverdue
                  ? 'text-red-600 dark:text-red-400 font-semibold'
                  : isToday
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : 'text-blue-600 dark:text-blue-400 font-medium';

                return (
                  <div
                    key={item.key}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenTask(item.boardId, item.task.id)}
                      className="min-w-0 flex-1 text-left space-y-1 focus:outline-none"
                    >
                      <div className="flex items-center gap-2 text-xs">
                        {item.kind === 'milestone' ? (
                          <Flag className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        ) : (
                          <CalendarClock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                        )}
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.task.title}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className={urgencyClass}>
                          {formatUrgencyText(item.deltaDays, item.kind)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{item.date}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                          {item.kind === 'milestone' ? `Milestone: ${item.label}` : 'Due date'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[140px]">{item.boardTitle}</span>
                      </div>
                    </button>

                    {canQuickToggleBoard(item.boardId) && (
                      <button
                        type="button"
                        disabled={togglingId === item.task.id}
                        onClick={() => handleToggleMute(item.task, false)}
                        title="Turn off notifications for this task"
                        aria-label={`Mute notifications for ${item.task.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <BellOff className="w-3 h-3" />
                        <span>Mute</span>
                      </button>
                    )}
                  </div>
                );
              })
            )
          ) : mutedTasks.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No muted tasks
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tasks with notifications toggled off will appear here so you can re-enable them anytime.
              </p>
            </div>
          ) : (
            mutedTasks.map((task) => {
              const boardTitle = boardMap.get(task.boardId)?.title ?? 'Board';
              return (
                <div
                  key={task.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenTask(task.boardId, task.id)}
                    className="min-w-0 flex-1 text-left space-y-1 focus:outline-none"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {task.title}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{boardTitle}</span>
                      {task.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Due {task.dueDate}</span>
                        </>
                      )}
                      {(task.milestones?.length ?? 0) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {task.milestones!.length}{' '}
                            {task.milestones!.length === 1 ? 'milestone' : 'milestones'}
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  {canQuickToggleBoard(task.boardId) && (
                    <button
                      type="button"
                      disabled={togglingId === task.id}
                      onClick={() => handleToggleMute(task, true)}
                      aria-label={`Enable notifications for ${task.title}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Bell className="w-3 h-3" />
                      <span>Turn on</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
