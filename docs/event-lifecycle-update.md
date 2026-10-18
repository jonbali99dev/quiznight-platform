# Event lifecycle and participant refinements

## Acceptance

- Events contains reusable setups with consistent cards and Edit, Host, Duplicate and Delete actions. Hosted events contains independent runs across all types, with date/time, type, status, filters and Delete.
- Hosting freezes the selected setup. Editing or removing a setup never changes existing runs. Existing codes, registrations, scores and reports survive migration.
- Delete removes an item from the library with confirmation; hosted deletion also invalidates joining, controls, display and shared results. Records are archived for recovery rather than cascaded away.
- Participants see static branding. Coffee answers and optional ratings submit atomically; no separate rating action or confirmation. The existing final answer review retains the duplicate-choice warning.
- Rating limits remain +6 / -6 with a signed limit of 3 per coffee. Feedback is a temporary bubble, without per-click network requests.
- Coffee reference explains the selected colour, keeps the scratch field fixed beside wrapping titles and supports a full processing descriptor independent of identification answers.
- Sensory and pour workflows insert after selection. Moving a parent moves its docked children; moving a child detaches it without changing scoring linkage.

## Structure

Shared event library contracts/components own common presentation and management. Quiz decks and tasting setups are typed reusable content; quiz sessions and tasting events are hosted snapshots in the same private Postgres schema. Separate scoring tables remain domain-specific, not separate databases. Avoid merging unrelated scoring engines for cosmetic consistency.

## Verification and release

Previous production: 244ade2925392af8c334e34ed5962c296aa57480. Feature branch: fix/event-lifecycle-and-coffee-flow. Check owner isolation, existing-data migration, revision conflicts, independent hosting and deletion, atomic submission/retry and rating limits in isolated Postgres before hosted migration. Run typecheck, units, build and browser flows on final source. Publish a preview and verify CI before main/production. Migration is additive; application rollback preserves data, but old clients do not manage new setup records.

Additional usability findings are reported separately, not added to scope.

## Feature boundaries

- `src/components/events/`: common setup cards and hosted-run rows.
- `src/components/tastings/`: tasting builder, settings, participant form, ratings, host, display and results.
- `src/lib/events.ts`: library contracts, common event types and hosted-run normalisation.
- `src/lib/tasting.ts`, `tasting-questions.ts`, `use-tasting.ts`: tasting configuration/scoring contracts and compact synchronisation.
- `src/lib/slide-order.ts`: editor grouping; visual docking never changes round scoring IDs. Duplicate creates a fresh round identity; Delete confirms docked group removal.
- `quiz_private.decks` / `tasting_setups`: reusable content; `sessions` / `tasting_events`: independent hosted snapshots. `event_management` owns the shared library, setup lifecycle and combined submission boundary. Domain scoring tables and helpers remain isolated behind the authenticated RPC.

## Usability follow-ups (outside this update)

- Tasting setup edits have no unsaved-navigation warning; the slide editor already does. Add equivalent protection and recovery in a focused follow-up.
- The narrow-screen host sidebar uses icons without visible labels. Labelled mobile navigation would help occasional organisers.
