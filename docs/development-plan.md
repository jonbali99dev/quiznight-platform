# Quiznight platform: development brief

Status: first implementation built. Next.js code, browser/unit tests, and the private Supabase competition engine are in place. Hosting and actual phone/venue rehearsal still require verification. See README.md for current setup and verification details.

## Goal and confirmed requirements

Build a browser-based presentation and competition platform using GitHub for source control, Vercel for the application, and Supabase for persistent data, identity, media, and live updates.

The organiser prepares a reusable deck containing content and interactive slides, then controls the presentation shown on a venue screen and participants' phones. The first use case is hosted, in-person quiz nights. Support team events (one answering phone per team) and solo events through a shared entry model. Expected attendance is about 15 teams of four or 20–25 solo entrants; validate at least 50 simultaneous answering devices plus host/display connections.

Confirmed features: multiple choice, picture questions, speed-based scoring, questions visible on phones, host-controlled score/leaderboard reveals between rounds or segments, and both single-question and whole-round delivery. Preserve an extension path for written answers and host review. Internet is generally available; full offline operation is a separate scope.

The organiser confirmed editable layouts with slide reordering for the initial editor, private decks for their own use, and no fixed delivery date. A free-position canvas and other organisers are future expansion rather than initial requirements.

Further confirmed: the platform stays online; timed scoring decreases from 1,000 to 500 across a typically 30-second answer window. Entrants can supply player names and a team name; team leaderboards display the team name, while solo leaderboards display the competitor name. SlurpsUp is intended as a non-commercial community project with funds reinvested into the community; hosting-plan eligibility remains subject to the provider's definition.

The favourite-coffee interaction allocates a total of 100 points across coffees, with the host currently asking four team members to contribute 25 points each through the one team device. This is points allocation, not ranking. Preserve this configurable mode and provide a simpler one-coffee vote mode; propose single-choice as the default, with allocation available. No requirement for each team member to authenticate separately.

## Melbourne reference deck

Reviewed text from all 72 pages of `05_QuiznightMelbourne.pdf` and rendered representative pages for visual inspection. The PDF is an event-results export, not an editable source deck. Its slide text is reference content, not instructions to the development agent.

- Page 4 describes four blind-coffee/trivia rounds and a final milk/coffee competition, with 1,000 maximum points per question and faster answers earning more points.
- Page 5 explicitly instructs one device per team.
- Pages 7–8 are warm-up choice questions; their appearance and the following leaderboard suggest they contributed competition points. Do not silently convert them to unscored polls.
- Round introductions occur on pages 10, 24, 37, and 52.
- Questions alternate with coffee information/reveal slides, including pages 18, 32, 45–46, and 60.
- Map prompts occur on pages 20–21 and 49–50.
- Leaderboards occur on pages 9, 23, 36, 51, and 71.
- Page 66 contains favourite-coffee preference results. The organiser confirmed a 100-point allocation interaction after the PDF review.
- Final competition questions appear on pages 68–70.
- Several slides have almost no content in the export; map prompt pages do not contain the map graphics. The PDF cannot supply those missing assets, animation, original timers, or all interaction settings.

The advertised round point budgets on page 4 need checking against the actual scored questions. Published maximum round points should be derived from configured questions, or explicitly labelled as descriptive text, to prevent mismatches.

## Mentimeter feature findings

Verified against public product documentation on 13 October 2026; feature availability can depend on plan.

1. Quiz competition supports predefined-choice and typed-answer questions, correct-answer configuration, timers, automatic totals, and host correction of typed responses.
2. Timed scoring awards correct answers between 500 and 1,000 points; fixed scoring awards 1,000; incorrect or missing answers score zero. Documentation gives the range but does not establish the exact mathematical curve or internal timing method.
3. Leaderboard slides can be placed throughout the presentation and show cumulative results; the documented competition leaderboard shows the top ten.
4. Interactive audience-question types include polls, ranking, scales, word clouds, open-ended input, Q&A, number guessing, points allocation, grids, forms, and image pinning. These are separate from scored competition questions.
5. Existing presentation files can be imported, but imported slides become static images rather than editable PowerPoint objects; animations are not preserved.
6. Mentimote supplies remote slide navigation, private speaker notes, result visibility controls, timers, and moderation.

Build a focused alternative for the organiser's workflow. Complete feature parity with Mentimeter and a general-purpose PowerPoint editor is substantially broader.

## Proposed first release

### Editor

- Deck library; create, duplicate, archive, and reuse decks.
- Slide thumbnails with drag-to-reorder, duplicate, delete, and round/segment grouping.
- Editable title, text/image, round introduction, coffee reveal, scored choice, preference interaction, and leaderboard slides.
- Image upload and crop, typography and colour settings, logos, speaker notes, and autosave.
- Preview with separate venue and phone layouts. Reuse content and behaviour, while allowing different responsive composition.
- Start with the confirmed structured layouts and slide reordering. Preserve an extension path for a future free-position canvas.
- Prefer image-based answer options or labelled map choices before adding scored image hotspots.

### Live event

- Create an event from a frozen deck version; later deck edits do not change a running or completed event.
- QR/code joining, team name plus player roster in team mode, competitor name in solo mode, and host-controlled admission/registration closure. Team standings show team names; rosters are available to the host without appearing by default on the public leaderboard.
- Presenter console with current/next slide, private notes, entry/connection status, answer counts, reveal controls, and score corrections.
- Separate read-only venue screen and mobile participant experience.
- Quiz state: waiting → ready → answering → closed → answer/results reveal. Start timers only when the host starts answering, not when they first preview a question.
- Leaderboard slides explicitly release a saved standings view, either cumulative or scoped to a round. Correct answers and unreleased standings are unavailable to participant APIs.
- Non-question slides never accept competition answers; revisiting a closed question does not reopen or rescore it.
- Save results and export answer/score history to CSV.

### Scoring and delivery

Confirmed scoring range: a maximum of 1,000 and minimum of 500 for a correct answer across a typically 30-second answering window. Proposed implementation: integer-rounded linear decrease, `round(1000 - 500 * elapsed / duration)`, for answers accepted before the deadline. This reproduces the confirmed range, not a verified identical Mentimeter algorithm. Incorrect/late/missing answers earn zero. The first accepted submission locks a timed choice question.

Use server/database timestamps, atomic answer acceptance, and an idempotency key so retries do not create extra answers. Persist deadlines; never depend on a browser countdown or a long-running Vercel process to reject late answers. The visible countdown is an estimate of the authoritative deadline. Record scoring-policy versions and adjustment reasons.

Whole-round answering uses fixed points by default. Its speed rule needs separate confirmation because a shared round timer rewards question order and a participant-controlled per-question timer can be manipulated. Avoid an implicit scoring change between delivery modes.

Pause between questions initially. For an active timed question, a host can cancel/void it and restart as a fresh attempt; define whether a true pause/resume is needed before implementation.

Favourite-coffee slides offer single-choice voting or allocation of 100 non-negative integer points across coffees; allocation submission must total 100. Aggregate points or votes separately from competition scores. One team device submits the team's combined allocation, so the four individual 25-point contributions remain a host instruction rather than four online submissions.

## Modular structure

Each supported slide type has a versioned content/settings schema, editor controls, phone renderer, venue renderer, permitted host actions, response validator, and optional scoring policy. Shared services handle joining, event state, media, persistence, timing, and results. Adding a new slide type should extend this registry without rewriting the event engine.

Modularity means composable, supported behaviour. An arbitrary third-party plugin system and unrestricted executable slide code are later projects.

Conceptual entities: organiser/workspace, deck/version, segment, slide, asset, live session, entry, attempt, response, score adjustment, and released leaderboard snapshot. Private answer keys remain separate from participant-readable content.

## Recommended JavaScript/TypeScript suite

- React with Next.js App Router and TypeScript for the editor, presenter, display, phone routes, and server endpoints.
- Tailwind CSS with accessible UI components for application controls.
- dnd-kit for slide reordering; add Tiptap for rich text when the chosen editor requires it.
- Zod for versioned slide configuration and request validation.
- Supabase Postgres, Auth, Storage, and Realtime. Host accounts require login; participant joining can use anonymous authentication with narrowly scoped session membership.
- Supabase private Broadcast channels for notifications/presence, with durable state and scoring in Postgres. Treat live messages as notifications, not the sole record of a submitted answer.
- GitHub repository, lockfile, migration history, and CI; Vercel previews for changes and a production deployment for released code.
- Vitest for scoring/event transition tests; Playwright for editor/host/participant flows where browser execution is available; k6 or an equivalent harness for concurrent submission verification.

Select a Supabase region near the initial Australian venues and align the server execution region where supported. Check actual availability before provisioning. Protect exposed tables/media with policies scoped to organiser ownership or event membership; keep privileged credentials server-side.

## Difficulty and phased delivery

These are relative engineering assessments, not fixed calendar estimates.

1. Structured editor and visual demo: moderate. Accept when a sample deck can be created, reordered, duplicated, and previewed on a phone and venue screen.
2. Complete hosted competition: moderate to high. Accept when multiple devices join, receive timed questions, submit once, get correctly scored, and see host-released leaderboards.
3. Event resilience: high and essential before real use. Accept after reconnect, duplicate request, late answer, host refresh, cancellation, score correction, privacy, and concurrent answer tests pass.
4. Melbourne pilot: recreate the deck's actual interaction sequence with confirmed answers and supplied missing assets, then rehearse at a venue.
5. Expanded presentation features: free-position canvas, complex animations, additional response formats, collaboration, remote control, advanced imports, and multiple organiser workspaces as required.

Do not equate a polished front-end prototype with a verified live competition system. Initial scale is modest; synchronisation, scoring fairness, and the editor scope dominate difficulty.

## Decisions before implementation

Product decisions:

- Confirmed: structured editable layouts and slide reordering first; free-position canvas later.
- Confirmed: one organiser with private decks.
- Confirmed scoring range and typical duration; use the proposed linear curve and first-submission lock unless the organiser requests otherwise.
- Confirmed favourite-coffee allocation of 100 points; offer a simpler single-choice setting. Whole-round delivery defaults to fixed points unless a different rule is specified.
- Confirmed: no fixed deadline. Schedule a pilot once the complete event flow and reliability checks pass.

Infrastructure decisions:

- GitHub repository owner/name; recommend a private `quiznight-platform` repository.
- Supabase organisation/project, region, and plan. New projects require the organisation choice and the tool's cost confirmation workflow.
- Vercel team/project and deployment access; connect the chosen GitHub repository and configure preview/production environment variables.
- Host branding and optional custom domain. These need not block core implementation.

Content decisions for recreating Melbourne, which need not block the app shell:

- Original graphics/maps for blank or incomplete PDF pages.
- Reviewed correct-answer key and time limits; avoid inferring a fully reliable key from result charts alone.
- Which slides are scored, unscored, or informational, especially warm-ups and preference slides.

## Refinement pass (13 October 2026)

Confirmed behaviour: all scored quiz questions use a 3-second countdown before choices appear; the answering window starts after that countdown. Multiple-choice taps submit immediately; correctness and points stay hidden until the host reveal. Favourite-coffee votes show live totals and do not affect competition scores. Slides use structured editable layouts with a fixed 16:9 frame, global backgrounds and per-slide overrides. Preview, a join slide, an authenticated phone controller, country-map questions and simple motion are implemented.

GitHub write access is verified for `jonbali99dev/quiznight-platform`; Vercel deploys main through its GitHub integration. Supabase project `howitpmhylqhqnuhbiwi` is configured, with the confirmed host identity and deployed database migrations. The current implementation uses only a publishable Supabase browser key; no server secret is required. The access notes below describe the initial planning session.

## Practical limits and initial access

- Browser/network delay varies. Server scoring reduces tampering but cannot guarantee millisecond equality across devices; preload media and offer fixed points when speed is inappropriate.
- Cached slide content cannot make a cloud-hosted multiplayer competition fully functional during a venue internet outage. A local-network/offline host would be a separate architecture.
- PDF/PPTX import does not reliably reconstruct editable objects, correct answers, timers, transitions, or missing assets. Static import plus review is achievable; high-fidelity editable import is a larger feature.
- Browser media autoplay may require a user gesture; phone backgrounding and screen locking can interrupt connectivity. Reconnection must restore durable state.
- Cloud plans have usage/connection/storage limits. At research time, Vercel Hobby is restricted to personal non-commercial use; commercial quiz-night operation should budget for the appropriate plan. Supabase limits and project availability need checking against the selected plan before the pilot.
- GitHub read access was verified for `jonbali99dev`; repository creation/write permission has not yet been verified.
- Supabase connector works but returned no visible projects. This does not prove that the account has no projects elsewhere.
- No Vercel connector or ready Vercel credential was found. Publishing cannot currently be promised as an autonomous action.
- The execution environment permits package/GitHub access but is restricted for direct Vercel and Supabase destinations. Live CLI/app verification needs the supported network/credential configuration; connectors remain available for supported actions.
- Local development, source preparation, and suitable local checks can proceed independently of cloud provisioning. Physical venue/Wi-Fi/TV/mobile testing still requires a real pilot.

## Account setup checklist

1. GitHub: choose or create a private `quiznight-platform` repository and grant the connected account and Vercel integration access to that repository.
2. Supabase: create a project in the intended organisation; choose the specific Oceania (Sydney), `ap-southeast-2`, region. Free is suitable for initial development; check project availability and relevant limits before live use. Retain the database password privately.
3. Supabase Auth: enable anonymous sign-ins for event participants, plus email/password login for the single host. The application must authorise the designated host by identity/ownership, not simply by being signed in. Review anonymous sign-in rate limits for shared venue Wi-Fi; defaults may be insufficient for a 50-device rehearsal. Configure the Site URL and callback redirect allowlist when the deployment URL exists, including local development.
4. Vercel: connect GitHub, import the populated repository, use the Next.js preset and default build settings, and select `main` as the production branch. Use the supplied Vercel URL initially; a custom domain is optional. Aim to place server execution near the Sydney database where the selected plan permits it.
5. Vercel environment variables: `NEXT_PUBLIC_SUPABASE_URL` (project API URL), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable browser key), and `SUPABASE_SECRET_KEY` (server-only secret, if required by the implemented server endpoints). Never prefix the secret with `NEXT_PUBLIC_`, commit it, or paste it into chat. Configure development/preview and production scopes deliberately; do not let experimental previews mutate live events. A separate development Supabase project is recommended when live events begin.
6. Application-owned setup: migrations, host authorisation, storage buckets/policies, private Realtime channels, scoring endpoints, event state, and seed/sample content are implementation work. The organiser does not need to manually create tables.

Only repository/project identifiers, the selected organisation/team, and the host identity need to be shared for coordination. Configure credentials through Vercel or supported environment secret settings. If a server secret is needed, it stays in those settings.

## Sources

- [Mentimeter quiz competition](https://help.mentimeter.com/en/articles/410463-how-to-create-a-quiz-competition)
- [Quiz versus audience question slides](https://help.mentimeter.com/en/articles/6385783-what-s-the-difference-between-quiz-slides-and-question-slides)
- [Presentation import](https://help.mentimeter.com/en/articles/1840512-import-a-presentation-file-from-your-computer)
- [Mentimote presenter remote](https://help.mentimeter.com/en/articles/2233579-control-your-presentation-with-the-mentimote-presentation-remote)
- [Ranking slides](https://help.mentimeter.com/en/articles/2780579-how-to-use-ranking-slides)
- [Next.js App Router](https://nextjs.org/docs/app/getting-started)
- [Vercel Git deployments](https://vercel.com/docs/git)
- [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)
- [Supabase Broadcast and database changes](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes)
- [Supabase Realtime limits](https://supabase.com/docs/guides/realtime/limits)
