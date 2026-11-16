<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Quiznight development and maintenance

These rules govern the agent's working method in this repository. User instructions
and existing authorization take precedence. Keep the Next.js managed block above.

Read [the maintenance skill](.agents/skills/quiznight-maintenance/SKILL.md) before
planning or implementing a change. Use its checklist proportionately; a copy edit
does not need a feature-sized process.

## Required working sequence

1. Define the requested outcome and observable acceptance criteria. Separate bugs,
   required improvements and optional additions. Ask only about material ambiguity;
   continue independent work while waiting. Do not add optional features silently.
2. Inspect the relevant implementation, callers, tests, Git state and environment.
   For a bug, reproduce it or identify concrete evidence before editing. State any
   verification limitation instead of presenting an assumption as a reproduction.
3. Plan the smallest coherent change. Work through one acceptance criterion or
   tightly coupled group at a time. Finish and verify that batch before expanding.
4. Make focused patches. Avoid broad string replacement across TSX/SQL/CSS, blanket
   CSS overrides, unrelated refactors and dependency changes without a specific need.
5. Run the earliest useful check immediately after each batch. Fix its cause before
   proceeding. Two unsuccessful fixes for the same failure trigger a fresh diagnosis,
   not a larger rewrite. Track discoveries outside scope for later work.
6. Review the complete diff, verify the affected user flow and prepare a reversible
   release. Verify the final source revision; edits after a check invalidate affected
   evidence. Report what changed, what passed and what remains unverified.

## Production discipline

- Use a feature branch and preview for substantial application changes. Low-impact
  documentation fixes can go directly to the authorized branch. Respect an explicitly
  requested delivery path and existing deployment authorization; do not invent
  repeated approval steps.
- Validate database changes in a local database or isolated development project
  before applying them to the hosted production project. A Vercel preview pointed
  at production Supabase is not an isolated database environment.
- Keep applied migrations immutable. Add ordered migrations, keep `supabase/engine.sql`
  consistent and preserve saved decks/events. Plan compatibility and recovery before
  changing deployed contracts. Do not debug new SQL functions first in production.
- Before release, record the target branch/project, checked revision, required checks,
  database compatibility and previous working commit. Deployment success alone is
  not proof that the host/participant flow works.
- Never expose secrets, overwrite user work, alter unrelated infrastructure or
  claim a mocked test verified the live service.

## Runtime and communication

- Batch independent reads; keep edits and dependent checks sequential. Keep tool
  output short. Install dependencies only when needed.
- Inspect server identity, port and source before reusing it. Never run `next build`
  concurrently with `next dev` against the same `.next` output. Stop only processes
  started for this task; use another port if ownership is uncertain.
- Run targeted checks during development, then the required release checks once
  the batch is stable. Repeat passing checks only after relevant edits or new evidence.
- Give brief updates on findings and decisions. Do not narrate every tool call or
  repeatedly ask permission for work already authorized.

## Shared skills and documentation continuity

Use `.agents/skills/cloud-handoff/SKILL.md` for project selection and PR/release handoffs. For UI work read `DESIGN.md`, `minimal-product-design` and `web-interface-review`; preserve established branding and components. Use installed React/composition and Supabase/Postgres skills only for relevant tasks. Existing maintenance rules and user requirements govern conflicts. Next.js version-matched docs remain authoritative; do not reinstall the retired next-best-practices skill.

Each PR states documentation impact. Update the repo-local handoff with meaningful workflow/architecture/access changes, and update `jonbali99dev/cloud-handbook` when its overview or backlog changes. Otherwise record a no-impact reason. Pending PR work must not be called live; link app and handbook revisions, and report any pending cross-repository sync. This instruction and the PR template are not a CI enforcement mechanism.
