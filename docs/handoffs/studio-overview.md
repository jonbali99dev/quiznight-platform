# Studio — current cloud entry point

Verified: 16 November 2026. Source repository jonbali99dev/quiznight-platform, main. App URL from repository: https://studio.loudcoffee.co. This documentation audit did not authenticate to production or mutate its data.

## Read in order

1. AGENTS.md and .agents/skills/quiznight-maintenance/SKILL.md.
2. This overview for current navigation and open work.
3. Root HANDOFF.md for the October 30 release evidence; later main changes supersede portions of its feature state.
4. docs/event-readiness-2026-10-31.md and the applicable feature guides.

Cloud handbook: https://github.com/jonbali99dev/cloud-handbook/tree/main/slurps-up/studio.

## Architecture and boundaries

Next.js 16, React 19, TypeScript, Supabase. Authoring, host, phone/controller, projector and participant components are under src/components; contracts/hooks are under src/lib. Database RPCs and ordered migrations are under supabase/. Server validation owns score/timing/permissions. Reusable setups and frozen hosted runs differ. Eventbrite operations remain in slurpsupsydney; Overhead uses its own database and deployment.

Supabase reference recorded in .env.example/HANDOFF.md: howitpmhylqhqnuhbiwi. Inspect current configuration before any service operation. Keep privileged credentials server-side. Do not enable project-wide CAPTCHA for anonymous participants. See docs/host-auth-setup.md for deferred host signup/email configuration.

## Open work and release truth

GitHub checked during this audit: PR #23 merged (white participant icons/fixed print cards); PR #21 OPEN (per-coffee/per-option points); PR #22 CLOSED without merge. PR #16 is also closed. Do not infer release state from an old chat or draft preview. Inspect PR #21's migration requirements and current remote main before resuming. A code revert does not undo an applied database migration.

## Cloud setup and checks

No dedicated reusable Studio environment was exposed in the saved configurations. In a cloud task, clone this repo, use package-lock.json and npm ci, then provision only required environment variables from .env.example via secure settings. .env.example contains placeholders, not ready-to-use credentials. Read current Next.js documentation before app code changes.

Checks: npm run typecheck, npm test, npm run build, npm run test:browser; database changes also need isolated DB execution. Build/dev/browser checks share .next and must run sequentially. Browser tests mock cloud responses; a real-phone rehearsal and venue-network check remain separate evidence.

This audit changed documentation only in Studio. Verification is link/path review and git diff --check, not a new app release or live-flow test.


## Shared skill setup

Repository-scoped skills and a documentation-impact PR template are installed under .agents/skills and .github/PULL_REQUEST_TEMPLATE.md. Read AGENTS.md for task routing; UI projects also record DESIGN.md. Reviewed source/version/file hashes are in .agents/skills-lock.json; the canonical pack and safe installer live in jonbali99dev/cloud-handbook. These are task instructions, not a new runtime dependency or automatic handbook synchronization service.
