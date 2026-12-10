# 2026-12-09: Task writes denied by Firestore's 1,000-expression limit

## Symptom

Every non-admin task write (save from the task detail modal, move, complete,
set reviewer, create) failed with `Missing or insufficient permissions`, even
for board owners and Board Managers. Chat still worked. The bootstrap admin was
unaffected. Hours of rule changes focused on role and permission logic did not
help.

## Root cause

Not a permissions logic error. Firestore rules evaluation hit the
1,000-expression-per-request limit. The Firestore emulator reports it directly:

```
Unable to evaluate the expression as the maximum of 1000 expressions to evaluate
has been reached. for 'update' @ L1242
```

- The task **update** rule recomputed
  `request.resource.data.diff(resource.data).affectedKeys()` 14 times, plus
  repeated role lookups.
- The task **create** rule re-validated every field, including checks already
  enforced elsewhere in the rule.
- `isAdmin()` short-circuited the expensive branches, which is why the admin
  still worked.
- Each attempt to fix it by adding more permission checks made the rule larger
  and the problem worse.

## Fix

**PR #1:** `canUpdateTaskAuthorized()` and `canMemberOrOwnerUpdateTask()`
compute affected keys, board, member, and assignee/reviewer change once with
`let`. `isValidTaskChanges()` validates only changed fields. Redundant subset
key lists were collapsed. Task create moved into `canCreateTask()` with `let`
bindings, and `isValidTask()` drops checks that the create rule already
enforces. Permissions are unchanged.

**PR #2 (found during the same review):** `deleteTask()` deletes a task's chat
messages before the task itself, but the message delete rule only allowed the
board owner or each message's sender. Board Managers couldn't delete tasks that
had other people's chat. Members with `canDeleteTasks` may now delete that
board's messages; viewers still can't delete other people's messages.

## Verification

`firestore.rules.test.ts` passes in the Firestore emulator, including the
original "Dirty Dozen" attack tests and new regression tests for full saves,
moves, large task creates (8 links, 8 milestones, 5 tags), and task deletes with
others' chat. Every Board Manager action was checked: column
create/edit/reorder/delete, subtask add/toggle/delete, chat, and task delete.

## Lessons

1. Run the emulator first. It names the exact reason for a denial; guessing
   cost hours.
2. A generic permission error can be a rules limit, not a role bug.
3. Test realistic payloads (large tasks) and every write a user action makes.
4. Never redeploy rules from an older copy. Line 2 of `firestore.rules` is a
   build marker; check it in the Firebase Console after deploying.

See [AGENTS.md](../../AGENTS.md) for the required workflow.
