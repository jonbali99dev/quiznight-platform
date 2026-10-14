---
name: quiznight-maintenance
description: Plan, implement, debug, verify and release focused changes to the SlurpsUp quiznight platform. Use for maintenance and feature adjustments in this repository.
---

# Quiznight maintenance

Use this skill with the root `AGENTS.md`. It describes the agent's engineering
workflow; it does not change the product requirements or override user authorization.

## 1. Establish a small, testable scope

Turn the user's notes into a short change brief using
[the brief template](references/change-brief.md). For a small task, keep it in the
working plan; for a substantial task, record it in the PR description or a task-specific
document. Do not create paperwork for every edit.

Capture the observed behaviour, expected behaviour, acceptance criteria, affected
areas and how they will be checked. Explain consequential assumptions. Resolve
only ambiguity that could change the implementation. A list of several improvements
is a backlog to sequence, not permission to rewrite every layer together.

## 2. Inspect and reproduce

- Check `git status`, the current branch and relevant instructions. Preserve user edits.
- Read the actual components/functions, their callers and existing tests before
  proposing a fix. Use current installed framework documentation for unfamiliar APIs.
- Confirm which server, build, URL and database a check will exercise. Record pre-existing
  failures separately. Reproduce bugs through the smallest relevant path.
- Prefer the existing architecture and dependencies. Identify why an additional
  abstraction or package is necessary before introducing it.

For this project, inspect these paths when relevant:

| Concern | Implementation and evidence |
| --- | --- |
| Slide editing/rendering | `editor.tsx`, `slide-view.tsx`, `appearance.tsx`, `globals.css`, browser checks |
| Competition flow | `host.tsx`, `controller.tsx`, `participant.tsx`, `display.tsx`, `use-session.ts` |
| Contracts/scoring | `src/lib/model.ts`, `tests/model.test.ts`, database API |
| Auth/configuration | `src/lib/supabase.ts`, `public-project.ts`, config tests, identity checks |
| Database changes | `supabase/engine.sql`, ordered migrations, `tests/database.sql` |

Component paths in the table are relative to `src/components`; `use-session.ts`
is under `src/lib`. Read the applicable Supabase/Vercel skills when doing work on
those services, and the React review skill when available after multiple TSX edits.

## 3. Implement and verify one batch

Choose a batch with one user-visible outcome, or a coupled contract change that
must move together. Identify its dependencies before coding. For coupled client/API
changes, define the expected payload and states first, check the server contract,
then connect the UI. Keep older saved data valid.

Use contextual patches and review each diff. Read whole affected functions rather
than relying on blind replacements. Edit the existing CSS rule or shared renderer
instead of accumulating overrides to overpower unknown styles. Extract shared
behaviour only when it reduces a demonstrated inconsistency.

For a bug, add or update a regression check when it tests meaningful behaviour.
Avoid tests that merely repeat implementation details. A small reversible visual
or copy change usually needs inspection rather than new tests.

Run the fastest relevant check after the edit. If it fails, inspect the error,
isolate the cause and change one hypothesis at a time. After two unsuccessful fixes,
re-read the affected path and environment before another attempt. Do not hide failures
with weaker assertions, disabled tests or an unrelated rewrite.

## 4. Choose verification by impact

| Change | Minimum appropriate verification |
| --- | --- |
| Instructions/documentation only | Review links/commands and scope; `git diff --check`. Skip application builds/tests. |
| UI/copy/layout | Typecheck for TSX; inspect the affected viewport and interaction. Use a relevant browser check when behaviour changes. |
| Scoring/state/contracts/auth | Relevant unit/API regression plus affected host/participant flow and authorization/privacy checks. |
| SQL/schema/policies | Execute the migration and affected RPC cases against a local/isolated database; rollback fixture data and exercise existing-data compatibility. |
| Dependency/framework/build configuration | Lockfile review, typecheck, unit checks, production build and affected browser flow. |
| Application release | `npm run typecheck`, `npm test`, `npm run build`, `npm run test:browser`; include database verification if the database changed. Reuse current successful evidence where valid. |

Application checks operate on the final source revision. Run build and dev/browser
checks sequentially because they share `.next`. Browser checks use port 3002 and mock
cloud responses; `tests/database.sql` separately exercises the deployed engine and
rolls fixtures back. Neither establishes real-phone or concurrent venue-network
reliability. The hosted SQL checks are release smoke checks after isolated validation,
not the first place to discover SQL runtime errors.

For a relevant runtime change, follow the affected flow beyond the visible page:
action -> request -> server authorization/state -> stored result -> returned state
-> host and participant views. Include refresh/reconnect or duplicate submissions
when that path is affected. Inspect a screenshot for layout changes; a DOM assertion
cannot establish appearance.

If a required environment or test is unavailable, finish all independent work, state
the exact gap and obtain the missing setup when necessary. Do not substitute a live
production mutation for a missing development database or call an unrun check passed.

## 5. Review and release

Before publication, review the complete diff for unintended changes, exposed data,
compatibility issues and leftover debugging. Keep optional additions outside the batch.

For an application release, record:

- Checked commit/source revision and destination branch/project.
- Passed checks, their environment and any unverified portion of the actual flow.
- Required migration/configuration order and compatibility with the currently deployed client.
- Previous working application commit and recovery approach. A code rollback does
  not undo a database migration; account for that separately.

Use feature branches/PR previews for substantial changes, with a clear problem,
resulting behaviour and validation. Proceed with publishing already authorized in
the conversation once the checks pass. Ask for a decision only when the action's
scope or authorization is genuinely missing.

Verify the deployed revision/status and the affected live path when access permits.
Report build/deployment success separately from live behaviour verification. For a
documentation-only update, publishing the instructions needs no app smoke test.

## Lessons to retain

- Broad edits across editor, CSS, participant state and SQL in a single batch delayed
  fault isolation. Verify smaller outcomes before starting the next.
- Reusing an old server produced misleading browser failures. Confirm the process,
  port and source before testing.
- PL/pgSQL variable/column name collisions appeared at execution, despite function
  creation succeeding. Use explicit SQL aliases and execute affected RPC branches
  in the isolated database before release.
- Test locators were brittle for wrapped form controls. Prefer accessible role/name
  locators and fix a locator only after verifying that the interaction itself works.
- Late changes invalidated earlier checks. Freeze a completed batch for its final
  verification; do not keep adding optional refinements during release.
