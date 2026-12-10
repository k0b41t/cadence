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

Only you deploy:

```
git pull
npm run deploy:prod
```

Then check that Firebase Console → Firestore → Rules shows the build marker
from line 2 of `firestore.rules`.

## When something gets lost

If a fix seems to have disappeared, compare the build marker and `git log` for
the file. Lost work is almost always a stale copy pushed over `main`. Ask Claude
to find the commit that removed it and restore it in a new pull request.

## Telling the assistants new rules

Add any rule both assistants should follow to `AGENTS.md`. `CLAUDE.md` and
`GEMINI.md` only point to it, so one edit reaches both tools.
