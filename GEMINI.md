# Gemini instructions

Read and follow [AGENTS.md](AGENTS.md) before changing anything. It is the
shared rulebook for Gemini / AI Studio and Claude, which both edit this repo.
Put rules that apply to every assistant there, not here.

The short version:

- Start from the latest GitHub `main`. Claude may have merged pull requests
  since this workspace last synced. If line 2 of `firestore.rules` shows a lower
  build marker than GitHub `main`, this copy is stale: sync before editing and
  never push or deploy it.
- Before and after any `firestore.rules` change, run the Firestore emulator
  tests, and bump the build marker on line 2 with every rules change. If this
  environment cannot run the emulator (it needs Java), do not change
  `firestore.rules` here. Tell the owner so the change can be made and tested
  elsewhere.
- Do not revert changes you did not make. Read `git log` before reworking a file.
- Run `npm run lint` and `npm run build` before handing off.
- The repo is public: no secrets and no new personal or school details.

Gemini / AI Studio-specific notes:

- Keep the AI Studio scaffolding listed in AGENTS.md (`DISABLE_HMR` handling,
  `metadata.json`, the `firebase-applet-config.json` loader).
- Use Conventional Commit messages (`feat(ui): ...`, `fix(rules): ...`) and say
  in the commit body what changed and what is unfinished, so the next session
  can pick it up.
- Do not deploy. The owner runs `npm run deploy:prod`.
