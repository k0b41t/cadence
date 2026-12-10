# Working on Cadence with two AI assistants

This page is for the owner. It describes how to move work between Google AI
Studio (Gemini) and Claude Code without one undoing the other. The rules the
assistants themselves follow are in [AGENTS.md](../AGENTS.md).

## The one rule

**GitHub `main` is the source of truth.** Every session, in either tool, starts
from the latest `main` and ends with its work on GitHub (pushed or in a pull
request). Nothing important should live only inside one tool.

## Handing off from AI Studio to Claude

1. In AI Studio, sync or push your changes to GitHub and confirm the commit
   shows up on `main` on github.com.
2. Ask Claude for the next task. Claude starts from GitHub `main`, works on a
   `claude/...` branch, and opens a pull request.
3. Review the pull request, then merge it from your terminal with the commands
   Claude gives you (see [Merging from the console](#merging-from-the-console)).

## Handing off from Claude to AI Studio

1. Merge Claude's pull request from your terminal.
2. In AI Studio, pull or re-sync from GitHub **before** asking Gemini for
   anything. If AI Studio's copy is older than `main`, its next push can
   overwrite what Claude did.
3. Quick check: line 2 of `firestore.rules` in AI Studio should show the same
   build marker as on github.com. If it is lower, AI Studio is stale.

## Merging from the console

Every time an assistant opens a pull request, it should give you the merge
commands with the branch name and PR number filled in. They look like this:

```
# With the GitHub CLI
gh pr merge <number> --merge

# Or with plain git
git checkout main
git pull origin main
git fetch origin <branch>
git merge --no-ff origin/<branch>
git push origin main
```

GitHub marks the pull request as merged once the commits reach `main`. If git
reports a conflict, run `git merge --abort` and ask the assistant to fix the
pull request.

## Firestore rules changes

Rules changes need the Firestore emulator tests, which need Java. Claude Code
can run them; AI Studio may not be able to. Prefer making rules changes in
Claude, and let AI Studio handle UI work. Either way, the build marker on line 2
goes up by one with every rules change.

## Deploying

Only you deploy, from your local clone on Windows:

```
git checkout main
git pull
npm run deploy:prod
```

`deploy:prod` fills the rules template from your gitignored `.env.local`
(`VITE_FIREBASE_*`, `VITE_BOOTSTRAP_ADMIN_EMAIL`, `VITE_SCHOOL_DOMAIN`), builds,
and deploys hosting and rules. Deploy after every merge that changes
`firestore.rules`, or the app's new writes are denied.

Then check that Firebase Console → Firestore → Rules shows the build marker
from line 2 of `firestore.rules`.

## When something gets lost

If a fix seems to have disappeared, compare the build marker and `git log` for
the file. Lost work is almost always a stale copy pushed over `main`. Ask Claude
to find the commit that removed it and restore it in a new pull request.

## Telling the assistants new rules

Add any rule both assistants should follow to `AGENTS.md`. `CLAUDE.md` and
`GEMINI.md` only point to it, so one edit reaches both tools.

## Loose ends and ideas

State at the end of 2026-12-10 (rules `r14`).

**Do soon**

- **Make the repo private.** Git history still contains the district admin email
  and domain from before they moved to `.env.local`. Removing them from history
  would need a force-push rewrite, so going private is the simple fix
  (GitHub → Settings → General → Danger Zone → Change visibility).
- **Delete old branches** once you are sure everything is merged. All of these
  were merged into `main`:
  - `fix/firestore-rules-expression-limit` (PR 1)
  - `fix/delete-task-chat-permission` (PR 2)
  - `chore/rules-deploy-marker` (PR 3)
  - `docs/agent-rules-guidance` (PR 4)
  - `claude/project-thread-ahh6sz` (PRs 5-6)
  - `claude/project-thread-akceq9` (PRs 7-8)
  - `claude/project-thread-vhd1ib` (PRs 9-10)
  - `claude/prereq-rules-1796889424` (PR 11)
  - `claude/project-thread-uidgph` (PR 12 and the Black Glass / Embossed follow-up, once merged)

  From the console: `git push origin --delete <branch>` for each one.
- **Open a board as a Board Manager after deploying r11 or later**, so the app
  writes each board's gate column list. Until then only the app enforces the
  prerequisite gate on boards set up under r10.

**Ideas for later**

- Checklist assignments notify through the in-app bell only. Email or phone
  push would need a server (Cloud Functions on the paid plan).
- Chat @mentions could move into the same per-user inbox later, so they stop
  depending on a listener for every board's chat.

- Sync color themes and fonts to the student's account, as Effects already are
  (needs a rules change).
- More effects (for example holographic or paper), or an intensity slider.
- Burndown chart for sprints (sprints and points exist; charts were left out).
- Server-side blocked escalation (for example a scheduled Cloud Function) if
  notifications should arrive when nobody has the app open.
- `motion` is in `package.json` but unused; ask before removing it. `@google/genai`
  and `express` stay (AI Studio scaffolding).

