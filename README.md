# SlurpsUp Quiz Night Studio

A private presentation editor and online competition app for community quiz nights. Built with Next.js, React, TypeScript and Supabase; deployable to Vercel.

## Included in this release

- Reusable private decks with autosave, revision checks, slide duplication, keyboard/pointer reordering and local draft recovery.
- Core slide types: title, text/image, round introduction, multiple-choice quiz, country-map quiz, favourite-coffee vote, leaderboard and join screen.
- Private image uploads (JPEG, PNG, WebP and GIF, up to 8 MB), signed URLs, three base themes and private speaker notes.
- A fixed 16:9 canvas, fullscreen presentation preview, editable text/colour/font/padding settings, deck-wide backgrounds and individual slide overrides.
- Left/right/large/fullscreen/background image layouts with contain or crop fit.
- Teams with player rosters and one answering phone, or named solo competitors. QR/code joining and host-controlled registration.
- A presenter console, authenticated phone controller, fullscreen venue screen and responsive participant interface.
- A server-controlled 3-second countdown hides choices before the full answering window opens. Server-timed 1,000–500 speed scoring; fixed 1,000-point scoring; immediate tap submissions, locked first answers and idempotent retries. Participants wait for the host reveal to see their outcome.
- Multiple accepted answer options, while each competitor submits one choice.
- Whole consecutive question segments share a timer and use fixed points.
- Single-choice favourite votes or 100-point allocations, with live totals separate from competition scoring.
- Host-controlled scored-question/leaderboard reveals, simple slide and ranking animations (respecting reduced motion), audited adjustments, void/restart, final standings, JSON audit export and CSV standings.
- Scored reveals first animate venue answer-count bars, then automatically reveal the correct answer after 3 seconds. Participant buttons and waiting/outcome screens stay separate from venue charts.
- Full-slide country maps use venue dot markers and reveal country names; title/text/label switches support image-only slides. Editor controls are grouped by layout, text, image, quiz parameters and notes.
- Private Realtime invalidation notifications plus periodic state refresh, persisted responses and separate host/player/display browser sessions.

- Grouped sensory and pour workflows: one atomic multiple-choice form, a separate sample reveal and round standings; private pour photos, numbered gallery, ranked 3/2/1 ballots and host crowd tie-breaks. Scores join the combined competition only on the first results reveal.
- Built-in team characters, optional compressed team photos and up to four small deck-wide partner logos. SVG partner logos are rasterized before upload. Native phone information slides, persistent map tallies and moving chart labels.

## Special rounds

Use **+ Sensory round** or **+ Pour competition** in the slide rail. The linked
intro/submission/voting/results slides are added together and remain editable.
Configure sensory samples and per-question points on its form slide. Configure
pour awards on the photo-submission slide (default 10,000, dropping by 1,000 per
place, stopping at zero). Each team ranks three different other pours, or all
available others if fewer than three. Resolve tied vote totals using the host or
phone controller’s crowd tie-break panel before publishing.

Start each submission/voting stage with Play. It closes when everyone eligible
has submitted or the timer ends. Results stay private until the linked results
slide is revealed. The sensory answer reveal and its following leaderboard share
one release; they cannot add the same points twice. Previously published ordinary
leaderboards update when you next reveal a leaderboard slide.

Photos resize on the device (avatar: 256 pixels / 45 KB; pour: 960 pixels / 180 KB).
Storage enforces WebP / 180 KB. Each team/round has one fixed private slot, with no
per-answer broadcasts. The two-screen preview simulates these rounds locally.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
cp .env.example .env.local
# Fill in the project's publishable key in .env.local.
npm run dev
```

Open `http://localhost:3000`. `/join` is the participant entry point; host, phone controller and venue links are created in the app. Browser checks use port 3002 to avoid reusing a production server on the development port.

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

The publishable key in `src/lib/public-project.ts` is deliberately public and protected by database authorization. The integration-provided `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` and legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` are also supported. Events and existing host sign-in do not need a service-role key. Optional public host registration needs one **server-side only**, to attest a CAPTCHA-verified signup in protected app metadata. Never put it in a `NEXT_PUBLIC_` variable. Select the right Supabase project separately for production and previews. The main branch is suitable as the production branch.

Host signup is visible, with an explanation while setup is pending. `/api/host-auth` verifies Turnstile for host forms only; anonymous participants call Supabase directly and do not load this endpoint or widget. **Keep Supabase's project-wide CAPTCHA off.** Host-only activation requires Turnstile keys, working confirmation emails and explicit registration switches; see [host authentication setup](docs/host-auth-setup.md). The database requires server-controlled `app_metadata.host_registration_verified` plus a confirmed email for new public organisers. Editable profile metadata grants no access. Existing confirmed allowlisted hosts keep their access. Never paste secret keys into chat.

Event logo uploads accept JPEG/PNG/WebP/SVG, rasterize locally to WebP (at most 480px and 60KB), and upload once to the public `quiz-event-logos` bucket. Public logos are intended for attendee displays; participant photos, answer sheets and notes retain their existing private storage. The logo migration must be applied before deploying the upload UI.

Confirm the Vercel project link, variables and deployed source revision when releasing. The production app is https://studio.loudcoffee.co (also available at https://quiznight-platform.vercel.app).

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
npm run test:database:local
```

Browser tests use Playwright and an installed Chromium. Set `QUIZ_BROWSER_PATH` if its executable differs from `/usr/bin/chromium`. Run `npx playwright install chromium` if using Playwright's bundled browser, then set the executable path accordingly. Browser tests mock cloud responses to verify actual editor/input/reconnect behaviour; they are not a live cloud end-to-end rehearsal.

After `npm run build`, use `QUIZ_TEST_SERVER=production npm run test:browser` to
check the compiled app. CI runs browser scenarios against that production build,
including natural animation playback without manually advancing animation time.

Deck style → Graphs controls the five graph colours and animation preference.
The default follows the device's reduced-motion setting; choose On to explicitly
enable presentation animations. Preview supports Replay reveal. Hosted events
snapshot deck settings when created, so start a new event after changing the style.

`tests/database.sql` exercises the actual deployed RPC, under the authenticated role with isolated identities, and rolls all fixture data back. It covers 50 sequential entries, ownership checks, private keys/notes/choices, countdown timing and early-answer rejection, first-answer locking, fixed/speed/map scoring, deck appearance snapshots and media access, voiding, live allocations and leaderboard releases. This checks sequential entries, not a 50-device concurrent network benchmark.

## Event rehearsal

The local database command needs Docker. It starts a disposable Postgres 17 container
without network access or exposed ports, applies every actual migration, runs the RPC
suite, and removes the container. `tests/local-supabase.sql` supplies lightweight Auth,
Storage and Realtime interfaces for those contract tests; it does not exercise the
Supabase HTTP services. Validate migrations here before the hosted release smoke check.

1. Sign in, create a deck, edit its questions and correct answers, and save.
2. Host a team or solo event; open the venue link in another window and press Full screen. Scan the phone-controller QR and sign in on your phone.
3. Join from at least two actual phones through the QR code.
4. Start the presentation, press Play, check the 3-second countdown on both devices, tap answers, close and reveal.
5. Show a leaderboard slide and explicitly reveal standings. Run a favourite-coffee vote and check that totals update live without a reveal.
6. Test a refresh/disconnect and restore a submitted answer, then finish and export.

## Current limits

- Online operation requires venue connectivity. Device/network latency affects speed scoring.
- True pause/resume during an answering window is not included; cancel/void and restart, or pause between questions.
- Whole-round presentation shows the first question on the venue screen; phones receive all consecutive questions in that segment.
- A submitted answer survives refresh. The host can move a team to another device with a single-use recovery link; the old device loses access.
- The editor uses structured layouts. Long text or excessive options may overflow; the editor flags this so you can reduce text size, padding or content. Free-position canvases, advanced animation, PPTX/PDF import, written-answer marking and multiple organisers are future work.
- Country maps use small-scale Natural Earth boundaries. Small islands may be missing; labelled answer buttons remain available. See `docs/map-data.md`.
- The sample coffee deck is editable starting content, not a complete reconstruction of the Melbourne PDF. Original missing maps/graphics and a reviewed answer key are still needed for that reconstruction.
- The phone/venue live flow still needs an actual deployed rehearsal. A working build and mocked browser tests do not prove venue-network reliability.

See `docs/development-plan.md` for the research and original requirements.

## Development workflow

Agents working in this repository follow `AGENTS.md` and the repository skill at
`.agents/skills/quiznight-maintenance/SKILL.md`. These cover focused change batches,
early verification, isolated database validation, release checks and recovery.

### Phone-first cuppings

Open **Studio → Tastings → Create a tasting**. Choose **Identify processing** for
blind process/fermentation guesses (with optional origin and altitude), or **Match
the coffees** for a coffee-list matching form. Add coffee details, check the private
sample-label answer key, and use **Preview phone** before saving. Started setups are
frozen; **Duplicate** creates a reusable draft for your next event.

Share the join link or QR, then start the shared window (30 minutes by default).
Participants enter a name and unverified email, keep editing locally, and make one
final submission. Repeated coffee choices are allowed with a warning. Fixed points
are ranked first; earliest server-recorded final submission breaks ties. The deadline
closes submissions even if the organiser’s phone is asleep. Publish results when ready;
use the optional **Results display** for a projector, or announce from the dashboard.

Set points independently per question, per matched coffee and per correct answer
option. Blank overrides inherit the default; zero awards zero. See
[granular tasting points](docs/tasting-granular-points.md) for controls and release order.

Personal notes and scratch guesses stay in that browser. They survive a refresh but
are not synced, exported, or recovered on another device. A host-issued recovery link
transfers registration and submitted answers, expires after 10 minutes, and revokes the
previous device’s entry access. Email alone cannot recover an entry. Participant emails
are available only to their owner and organiser; public standings contain names and scores.

Tastings use an additive migration, two private RLS tables and the existing authorised
RPC. Draft edits stay on-device; one final save is scored atomically. Compact status
checks run every 15 seconds during a participant’s tasting, 5 seconds on the organiser
and display, and slow down in the background and after publication. No per-answer
broadcasts or background scheduler are needed. Run `npm run test:database:local` to
exercise the cupping contracts alongside the existing quiz and special-round checks.

### Event setup and shared results

The Events library combines presentation quizzes, blind coffee matching and processing
identification. Create opens the format chooser; Host opens that setup’s controls.
Started tasting setups stay frozen; Reuse creates a fresh copy.

Identification uses compact optional question rows, each with points, answer layout
and sample scope. Country and continent can both be enabled. Country options start
from a curated producing-country list and can be narrowed for multiple-choice questions.
Each coffee has its own altitude threshold, decaf answer and custom-question answer key.
Saved colours stay with coffees through reordering and result charts.

Optional coffee ratings use separate positive/negative budgets of six, capped at a
signed -3..3 per sample. Button taps stay local; Submit coffee ratings sends one final
ballot. Ratings never change quiz points. Published summaries show identification
accuracy and preference totals; tasting standings include submission duration.

Tasting presentation controls choose Join, Progress, Coffee reveals, Favourites or
Standings. Intro text and enabled sections are editable in setup. Once results are
published (or a quiz is finished), Create results link stores an aggregate snapshot
for public reading. Names are anonymised unless explicitly included. Emails, private
notes, UUID identities and individual answer sheets are excluded. Revoke link removes
access; publishing again creates a new link. Public viewers don’t need an account.
