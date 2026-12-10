# Instructions for AI coding assistants (Gemini, Claude, and others)

Cadence is a Vite + React single-page app. The browser talks directly to Firebase
Authentication (Google sign-in) and Cloud Firestore. All access control lives in
`firestore.rules`; the intended behavior is specified in `security_spec.md`.

## Firestore rules: required workflow

1. **Run the emulator tests before and after any change to `firestore.rules`.**
   Do not guess at permission errors. The emulator prints the exact reason a
   request was denied (for example, the 1,000-expression limit).

   ```
   npm install --no-save firebase-tools @firebase/rules-unit-testing tsx
   npx firebase-tools emulators:exec --only firestore --project cadence-rbac-test "npx tsx firestore.rules.test.ts"
   ```

   Requires Java (JDK 21+). The run must exit with code 0. Every
   `assertSucceeds` and `assertFails` in `firestore.rules.test.ts` must hold.

2. **Bump the build marker on line 2 of `firestore.rules`** (`r3` → `r4` …) with
   every rules change. Never commit or deploy a lower number: that means the
   file came from an older copy and would undo fixes.

3. **Keep rules under Firestore's 1,000-expression-per-request limit.**
   - Bind repeated values once with `let` inside a function (affected keys,
     `get()` results, `request.resource.data`, `resource.data`).
   - Never call `request.resource.data.diff(resource.data).affectedKeys()` more
     than once per rule. Compute it once and pass it to helpers.
   - On update, validate only the fields that changed.
   - When a rule exceeds the limit, Firestore returns a generic
     `Missing or insufficient permissions`. It looks like a role bug but is not.
     The emulator output says `maximum of 1000 expressions`.

4. **Add a regression test** to `firestore.rules.test.ts` for any permission bug
   you fix, with realistic payloads (as the app's code in
   `src/lib/kanbanService.ts` actually sends them, including large tasks).

5. **Check the client code path, not just the rule.** One user action can make
   several writes (for example, `deleteTask()` deletes subtasks and chat messages
   before the task). Each write must be allowed.

## Deploy

The owner deploys with `npm run deploy:prod` after `git pull`. A successful rules
deploy prints `released rules firestore.rules to cloud.firestore` and
`Deploy complete!`. Line 2 of the rules in Firebase Console → Firestore → Rules
then shows the new build marker.

## Incident history

- [2026-12-09: task writes denied by the 1,000-expression limit](docs/incidents/2026-12-09-firestore-rules-expression-limit.md)
