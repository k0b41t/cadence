# Security Specification — Cadence Multi-User RBAC & Admin Firestore Rules

## 1. Data Invariants

1. **Identity & Email Verification**: All writes require `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Global Admins**: Global administrators are verified via `isAdmin()`, which checks `request.auth.token.email_verified == true` alongside either the bootstrapped runtime admin email (`VITE_BOOTSTRAP_ADMIN_EMAIL` in `.env.local`, written into the deployed rules by `scripts/build-rules.mjs`) or a trusted `/admins/{uid}` document. Admins have full access to all boards and utilities across the workspace.
3. **PII Isolation & Safe Collaboration Lookup**: User emails are strictly isolated in `/users/{userId}/private/info`. Collaboration lookup uses `/emailLookup/{sha256(email)}` with `allow list: if false;` and zero plaintext email fields.
4. **Master Gate & Granular Board Permissions**:
   - The Board (`/boards/{boardId}`) is the ownership anchor (`ownerId`).
   - Board Creators and Admins can grant, update, and revoke collaborator permissions in `/boards/{boardId}/members/{memberUid}` (`canView`, `canCreateTasks`, `canEditTasks`, `canDeleteTasks`, `canManageColumns`, `canAssignTasks`).
   - Every sub-resource write (`columns`, `tasks`, `subtasks`, `messages`) checks both the parent Board's existence/status AND the caller's role/permission flag via `get()`.
   - Revoking a member deletes `/boards/{boardId}/members/{memberUid}` and synchronously removes all access to the board and its subcollections.
5. **Board-Scoped Assignee & Reviewer Integrity**: Setting or changing `assigneeId` or `reviewerId` requires `canAssignTasksOnBoard(boardId)` (automatically true for Global Admins, Board Creators, members with `canAssignTasks == true`, and legacy `manager` roles). When set (`!= ''`), `assigneeId`/`reviewerId` MUST belong to the board creator (`board.ownerId`), an active board member, or a global admin.
6. **Task Chat Log Integrity**: Messages in `/boards/{boardId}/messages/{messageId}` require board membership (`canAccessBoard(boardId)`) and board active status (or global admin), must reference an existing task `/boards/{boardId}/tasks/{taskId}`, must bind `senderId == request.auth.uid`, and are immutable after creation (deletable only by sender, board creator, or admin).
7. **Invite Escalation Prevention**: When redeeming `/boards/{boardId}/invites/{inviteId}`, the created `/boards/{boardId}/members/{uid}` document MUST match the invite's exact permission booleans and `role`, and `active == true`.
8. **Atomicity Guarantee**: Creating `/users/{uid}/boardRefs/{boardId}` during invite redemption requires `existsAfter(/databases/$(database)/documents/boards/$(boardId)/members/$(uid))` in the same batch.
9. **Terminal State Locking**: Archived boards (`status == 'archived'`) block all non-admin updates to the board and all non-admin writes to columns, tasks, subtasks, messages, and invites.
10. **Temporal Integrity & Immutability**: `createdAt == request.time` on create, immutable on update; `updatedAt == request.time` on create and update; `createdBy == request.auth.uid` on new task/column/subtask/invite creation.
11. **Task Link & Milestone Integrity**: Task `links` and `milestones` are lists of at most 8 items and `tags` at most 5. Rules cannot loop over list items, so they check only that the first link uses an `http(s)://` URL; the app sanitizes every item on write and again on read (`normalizeStoredTask`), dropping any non-`http(s)` link. `placedOnColumnAt`/`completedAt`/`dueDate`/`reviewedAt` must be empty or `YYYY-MM-DD`.
12. **Column Threshold Color & Notification Toggle Integrity**: Column `colorRules` are bounded to 6 rules with integer thresholds (`1..100`) and either preset color tokens (`slate`, `amber`, `red`, `emerald`, `blue`, `violet`) or strict 7-char hex RGB strings (`^#[0-9a-fA-F]{6}$`), and `Task.notificationsEnabled` is strictly boolean.
13. **Access Whitelist, User Permissions & Join-Code Gate**: Only global admins (`isAdmin()`) or verified users with an active `/whitelist/{email}` document (`isAllowedWorkspaceUser()`) can initialize a user profile, register `emailLookup`, or participate in boards. Creating new `/boards/{boardId}` documents additionally requires `isAdmin()` or `whitelist/{email}.canCreateBoards == true` (`canUserCreateBoards()`). Only `isAdmin()` can list or modify `/whitelist` or `/accessCodes`. Verified users may redeem an active `/accessCodes/{codeId}` to create only their own `/whitelist/{email}` entry bound to that code's exact `label`, `canCreateBoards` permission, and `active: true` (cannot overwrite suspended entries or escalate `canCreateBoards`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Admin Email Spoofing**: User signs in with `email: "<bootstrap admin email>"` and `email_verified: false` and attempts to list `/boards` or read another user's board. -> `PERMISSION_DENIED`
2. **Self-Assigned Global Admin**: Non-admin User B attempts to create `/admins/{uid_B}` to escalate to global admin. -> `PERMISSION_DENIED`
3. **Self-Assigned Board Membership**: Non-member User B attempts to create `/boards/board_1/members/{uid_B}` with `canManageColumns: true` without an invite or owner grant. -> `PERMISSION_DENIED`
4. **Invite Privilege Escalation**: User B redeems a `viewer` invite (`canCreateTasks: false`) while submitting `canCreateTasks: true` in `/boards/board_1/members/{uid_B}`. -> `PERMISSION_DENIED`
5. **Viewer Task Creation Bypass**: Board member User B with `canCreateTasks: false` attempts to create a task in `/boards/board_1/tasks/t_new`. -> `PERMISSION_DENIED`
6. **Contributor Column Tampering**: Board member User B with `canCreateTasks: true, canManageColumns: false` attempts to rename or delete a column. -> `PERMISSION_DENIED`
7. **Unauthorized Task Deletion**: Board member User B with `canEditTasks: true, canDeleteTasks: false` attempts to delete a task. -> `PERMISSION_DENIED`
8. **Non-Admin Archived Board Mutation**: Board creator or member attempts to create a task, message, or update a column on an `archived` board. -> `PERMISSION_DENIED`
9. **Blanket List Scraping**: User B attempts `list` on `/boards`, `/emailLookup`, `/users`, or `/boards/board_1/invites`. -> `PERMISSION_DENIED`
10. **BoardRef Orphan Spoofing**: User B attempts to create `/users/{uid_B}/boardRefs/board_1` without being a member of `board_1`. -> `PERMISSION_DENIED`
11. **Shadow Field & Value Poisoning**: Board member attempts to inject `isAdmin: true` or a 10KB description into a task update. -> `PERMISSION_DENIED`
12. **PII Leak Attempt**: Board member User B attempts to `get` `/users/{uid_A}/private/info` of the board creator. -> `PERMISSION_DENIED`
13. **Outsider Assignee Injection**: Board contributor attempts to assign a task to an outsider UID who is not allowed on the board. -> `PERMISSION_DENIED`
14. **Chat Sender Spoofing & Outsider Chat Post**: Non-member attempts to post to `/boards/board_1/messages`, or member attempts to post with `senderId != request.auth.uid`. -> `PERMISSION_DENIED`
15. **Unsafe Task Link Injection**: Board contributor attempts to attach a `javascript:alert(1)` link to a task. -> `PERMISSION_DENIED`
16. **Column Color Rule Poisoning**: Board creator or manager attempts to inject an arbitrary color value (`expression(alert(1))`) or negative threshold into `Column.colorRules`. -> `PERMISSION_DENIED`
17. **Unwhitelisted, Board-Creation Escalation & Forged Access-Code Bypass**: Verified user whose email is NOT in `/whitelist` attempts to create `/users/{uid}`, list `/whitelist` or `/accessCodes`, self-whitelist with an inactive/missing code, escalate `canCreateBoards: true` when redeeming a restricted code, create `/boards/{boardId}` when `canCreateBoards` is `false`, or re-activate a suspended whitelist entry. -> `PERMISSION_DENIED`

## 3. Task update key groups (rules r5)

A non-admin task update must change keys from exactly one group (plus `updatedAt`), and only that group's fields are validated:

| Group | Keys | Needs |
| --- | --- | --- |
| move | `columnId`, `position`, `placedOnColumnAt` | `canEditTasks` (column must exist) |
| edit | task detail fields incl. `assigneeId` | `canEditTasks`; changing the assignee also needs assign rights |
| review | `reviewed`, `reviewedAt`, `reviewedBy` | `canEditTasks`; `reviewedBy` must be empty or the caller |
| assign | `assigneeId` | assign rights (manager role or `canAssignTasks`) |
| reviewer | `reviewerId` (+ review reset fields) | assign rights |
| planning | `sprintId`, `storyPoints` | `canEditTasks`; sprint must exist on the board, points are whole numbers 0-100 |
| prereqs | `prerequisiteIds` | `canManageColumns` (Board Managers) or the board owner; see section 8 |
| block | `blocked`, `blockedReason`, `blockedNote`, `blockedBy`, `blockedAt`, `blockerUserId`, `blockerTaskId`, `blockedMentions` | `canEditTasks`, assign rights, or being the task's assignee (see section 7) |

Admins may change any mutable field in one write. New task fields should get their own group so the heaviest writes stay under the 1,000-expression limit (`npm run test:rules` measures the headroom).

## 4. Activity log (rules r6)

`/boards/{boardId}/activity/{activityId}` is an append-only log the app writes after each task change (created, moved, edited, completed/reopened, assigned, reviewer set, reviewed, deleted). Anyone who can access the board can read it. A whitelisted user with board access can add entries only as themselves (`actorId == request.auth.uid`, `createdAt == request.time`) on an active board. Nobody can edit an entry. Only the board owner or an admin can delete entries (used when a board is deleted). The log shows who made a change; because the app writes it, it is a teaching aid, not a tamper-proof audit trail.

## 5. Chat @mentions (rules r7)

Task chat messages may carry an optional `mentions` list (at most 10 user ids) naming the teammates written as `@Name` in the text. The rules bound its type and size only; the app fills it from board members and shows mentions in each person's Notifications.

## 6. Sprints and story points (rules r8)

`/boards/{boardId}/sprints/{sprintId}` holds a board's sprints (`name`, `goal`, `startDate`, `endDate`, `status` planned/active/closed). Anyone with board access can read them. Board managers (`canManageColumns`), the board owner and admins create and edit them on active boards; the owner, admins and managers can delete them. Tasks may carry `sprintId` ('' = backlog; otherwise an existing sprint on the same board) and `storyPoints` (whole number 0-100). They change through the `planning` key group above.

## 7. Blocked flags (rules r9)

Any editor, Board Manager, or the task's assignee (even with a viewer role) can flag a card as blocked on an active board. The app always writes the whole block state, and the rules check it as a whole:

- **Raised:** `blocked == true`, `blockedReason` is one of `teammate`, `technical`, `requirements`, `other`, `blockedNote` is 1-300 characters, `blockedBy` is the caller and `blockedAt == request.time`. When an already-blocked card's note is edited, `blockedBy` and `blockedAt` may stay as they were, so the age is kept. `blockerUserId` is '' or a person who can hold a task on the board; `blockerTaskId` is '' or another existing task on the same board; `blockedMentions` is a list of at most 10 ids.
- **Cleared:** `blocked == false` and every other block field is empty (`blockedAt == null`, `blockedMentions == []`).

The app records `blocked` (detail = reason key) and `unblocked` (detail = the one-line note on how it was solved) in the activity log; block stats are built from those entries. Notifications and escalation are worked out in the browser from the task fields, so they need no extra writes: Board Managers, the named blocker, the blocking task's assignee, and anyone @mentioned in the note see the card in Notifications. After 24 weekday hours (Saturday and Sunday do not count) the card is shown as escalated, Board Managers are alerted again and admins get a teacher alert.

## 8. Prerequisites and the gate column (rules r10, enforced in r11)

Tasks may carry `prerequisiteIds`, at most **5** tasks that must be done first ("Blocked by"; the app shows the reverse as "Blocks"). Only Board Managers (`canManageColumns`), the board owner and admins can change it, through its own key group. The rules require every listed task to exist on the board, refuse a task listing itself, and refuse a two-task loop (listing a task that already lists this one). Longer loops (A→B→C→A) would need more reads than the rules allow and are refused by the app. Five is the cap because each check reads one task, and with the board, member, whitelist and admin reads a request may make at most 10.

A board may carry `prereqGateColumnId` and `prereqGatedColumnIds`: the gate column and every column after it, in board order, so the list's last entry is the board's last column. Board Managers, the board owner and admins set both together on an active board, in a write that changes nothing else; the list must start with the gate column, and both are empty when there is no gate. The app rewrites the list whenever a Board Manager has the board open and the columns have changed.

**Gate:** a member without `canManageColumns` may move a task that has prerequisites into a column in `prereqGatedColumnIds` only if every prerequisite is done: `completed == true`, in the board's last column, or deleted. Board Managers, the board owner and admins may override it. Until a manager opens the board after r11 is deployed, a board whose gate was set under r10 has no list, so only the app enforces its gate.

## 9. Appearance on the user profile (rules r12, r13)

`/users/{uid}` may carry `effect`, one of `none`, `glass`, `neon`, `embossed`, `grain`, `matte`. Only the owner writes it, in the same update group as `theme` (alone or together, plus `updatedAt`). Color themes and fonts are not stored in Firestore.

## 10. Assigned checklist items and the inbox (rules r14)

A checklist item (`boards/{b}/tasks/{t}/subtasks/{s}`) may carry `assigneeId` (`''` or a board person, checked like a task assignee). Setting or changing it needs the assign right (board owner, admins, members with `role == 'manager'` or `canAssignTasks`), on create and in its own update group (`assigneeId`, `updatedAt`).

**Ticking:** an unassigned item can be ticked by anyone who can edit tasks (unchanged). An assigned item can be ticked only by its assignee, the parent task's assignee or reviewer (for example the student collecting permission slips and the one counting them), or someone with the assign right. Assignees, task assignees and reviewers must still be able to access the board. The board must be active unless the caller is an admin.

**Inbox:** `users/{uid}/notifications/{subtaskId}` holds notes of kind `checklist_assigned`. Any whitelisted user who can access the board may create one, but only for a checklist item whose `assigneeId` is that `uid`, with `actorId == request.auth.uid`, never for themselves, with a fixed key set and `createdAt == request.time`. Its id is the item's id, so each item notifies its assignee at most once (creates cannot overwrite). Only the recipient can get, list or delete notes; nobody can update them. Copying a board or importing it drops checklist assignees.
