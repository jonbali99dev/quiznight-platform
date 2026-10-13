# SlurpsUp Quiz Night Studio

A private presentation editor and online competition app for community quiz nights. Built with Next.js, React, TypeScript and Supabase; deployable to Vercel.

## Included in this release

- Reusable private decks with autosave, revision checks, slide duplication, keyboard/pointer reordering and local draft recovery.
- Six modular slide types: title, text/image, round introduction, multiple-choice quiz, favourite-coffee preference and leaderboard.
- Private image uploads (JPEG, PNG, WebP and GIF, up to 8 MB), signed URLs, three themes and private speaker notes.
- Teams with player rosters and one answering phone, or named solo competitors. QR/code joining and host-controlled registration.
- A presenter console, separate venue screen and responsive participant interface.
- Server-timed 1,000–500 speed scoring; fixed 1,000-point scoring; locked first submission and idempotent retry confirmation.
- Multiple accepted answer options, while each competitor submits one choice.
- Whole consecutive question segments share a timer and use fixed points.
- Single-choice favourite votes or 100-point allocations, separate from competition scoring.
- Host-controlled answer/leaderboard reveals, audited adjustments, void/restart, final standings, JSON audit export and CSV standings.
- Private Realtime invalidation notifications plus periodic state refresh, persisted responses and separate host/player/display browser sessions.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
cp .env.example .env.local
# Fill in the project's publishable key in .env.local.
npm run dev
```

Open `http://localhost:3000`. `/join` is the participant entry point; host and venue links are created in the app.

## Supabase

The initial migrations have already been applied to project `howitpmhylqhqnuhbiwi` in Sydney. Do not reapply them to that project manually. For a new project, apply the ordered files in `supabase/migrations` with the Supabase CLI.

1. Enable anonymous sign-ins in Authentication so participant and venue browsers can join without email/password registration. Review its per-IP limits for venue Wi-Fi; allow capacity for at least 50 participants plus the venue display during rehearsal. The project settings control this, not SQL migrations.
2. Create and confirm an email/password user for `jonbali99dev@gmail.com` through Authentication → Users. This email is the sole host allowlist entry. Login alone does not grant host access; the database also checks the verified identity.
3. Configure the deployed Site URL and allowed authentication redirects if using account recovery/email flows.
4. Use a separate development project once live events begin, to keep experimental deployments from changing live data.

The `quiz_private` schema is not exposed through the Data API. No participant/host role has raw table access. The sole public RPC is an invoker wrapper around a private, identity-checked dispatcher. Answer keys, future slides and private notes are never included in participant state. Private Storage reads are scoped to the host or current event media; Realtime reads require event membership.

RLS is enabled without permissive policies on private engine tables intentionally: access is denied unless it passes the checked RPC. Supabase advisors may report this as informational, and flag the event-scoped anonymous Realtime/Storage access as a warning; anonymous competitors are an intentional requirement.

## Vercel

Import `jonbali99dev/quiznight-platform`, select Next.js, and use the default build command. This SlurpsUp installation defaults to the confirmed Supabase project using its publishable browser key, so missing Vercel variables no longer prevent login. To point a deployment at another project, configure both overrides:

```text
NEXT_PUBLIC_SUPABASE_URL=https://howitpmhylqhqnuhbiwi.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key from Supabase>
```

The publishable key in `src/lib/public-project.ts` is deliberately public and protected by database authorization. The integration-provided `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` and legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` are also supported. No Supabase secret/service-role key is required by this implementation. Never put one in a `NEXT_PUBLIC_` variable. Select the right Supabase project separately for production and previews. The main branch is suitable as the production branch.

The code and database do not establish that Vercel is deployed: confirm Vercel's project link, variables and successful build in its dashboard. Vercel account tools are not available in the implementation session.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
```

Browser tests use Playwright and an installed Chromium. Set `QUIZ_BROWSER_PATH` if its executable differs from `/usr/bin/chromium`. Run `npx playwright install chromium` if using Playwright's bundled browser, then set the executable path accordingly. Browser tests mock cloud responses to verify actual editor/input/reconnect behaviour; they are not a live cloud end-to-end rehearsal.

`tests/database.sql` exercises the actual deployed RPC, under the authenticated role with isolated identities, and rolls all fixture data back. It covers 50 sequential entries, ownership checks, private keys/notes, first-answer locking, fixed/speed scoring, voiding, allocation validation and leaderboard releases. This is capacity coverage, not a 50-device concurrent network benchmark.

## Event rehearsal

1. Sign in, create a deck, edit its questions and correct answers, and save.
2. Host a team or solo event; open the venue link in another window.
3. Join from at least two actual phones through the QR code.
4. Start the presentation, open a question, submit answers, close and reveal.
5. Show a leaderboard slide and explicitly reveal standings.
6. Test a refresh/disconnect and restore a submitted answer, then finish and export.

## Current limits

- Online operation requires venue connectivity. Device/network latency affects speed scoring.
- True pause/resume during an answering window is not included; cancel/void and restart, or pause between questions.
- Whole-round presentation shows the first question on the venue screen; phones receive all consecutive questions in that segment.
- A submitted answer survives refresh on the same browser. Clearing browser data or changing devices requires host-assisted recovery, which is not yet implemented.
- The editor uses fixed editable layouts. Free-position canvases, animation, PPTX/PDF import, written-answer marking, additional interaction types and multiple organisers are future work.
- The sample coffee deck is editable starting content, not a complete reconstruction of the Melbourne PDF. Original missing maps/graphics and a reviewed answer key are still needed for that reconstruction.
- The phone/venue live flow still needs an actual deployed rehearsal. A working build and mocked browser tests do not prove venue-network reliability.

See `docs/development-plan.md` for the research and original requirements.
