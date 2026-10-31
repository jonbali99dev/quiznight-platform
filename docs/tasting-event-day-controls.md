# Processing tasting: event-day controls

## Acceptance and delivery sequence

1. Preserve saved setups, hosted snapshots, existing scoring, and anonymous joins.
2. Organise settings into compact expandable groups. Configure favourite coffee limit (3 initially), contestant limit (15 initially), dislikes, sample icons, participant characters and manual reveals.
3. Keep unscored written questions in existing standalone blocks. Verify they save and submit without adding points.
4. Bundle a licensed Halloween SVG selection locally. Use one shared sample identity on phones, projector and printable labels/reveal cards. Print locally with adjustable card size; never send answer keys to unjoined phones or print services.
5. Persist presenter reveal position: coffee cards in sample order; winners below the chosen suspense threshold together, then third/second/first (or configured count) on host action. Preview uses the same reveal logic. Display limits must not alter stored scores.
6. Verify schema defaults, limits, ties, host-only controls, response privacy, refresh, printing and mobile layout. Run full release checks and isolated concurrent submission rehearsal.
7. Remove only demonstrated dead code in affected paths. Keep migrations, compatibility helpers, tests and operational scripts. No speculative rewrites before the event.

## Capacity

Icons and printable cards are static/local browser work. Votes remain part of final submission. Reveal actions update presentation position, not the event content revision, so 50 phones do not refetch their full form on each host click. Host/display poll presentation metadata; immutable phone results stop polling. Existing Supabase Auth rate limits remain external configuration.

## Release

Target: jonbali99dev/quiznight-platform main → existing Vercel project.
Previous production: 3d4c9c02d5dd08cefd3e5f83ad36c2f9e7dd6824.
Additive migration runs only after isolated validation. Existing saved settings have fallback defaults; no event data is deleted or regenerated.

## Host controls

- Save the setup before creating the hosted event. Hosted events keep a snapshot; changes to a reusable setup apply to its next hosted run.
- **Coffee favourites:** enable ratings, choose whether to allow dislikes, independently hide dislike totals, and set the number of favourite cards. Only those cards appear in favourites and newly shared reports.
- **Presentation & reveals:** expand the section and enable **Presenter-controlled reveals**. Its top-place count stays visible but disabled when the feature is off. The contestant display limit and other presentation settings work independently. On the host page, choose a results section and use **Reveal next**, **Reveal all**, or **Reset reveals**. Preview uses the same sequence. Tied places reveal together; the display limit is a strict number of cards/people. Up to three favourite coffees use bounded, staggered cards; tied places have equal emphasis.
- **Theme & participant display:** Halloween events use the bundled icon set unless letters/numbers are selected explicitly. Enable participant characters before hosting to offer icon selection at registration.
- **Print sample cards:** available in setup and host controls. Choose blind labels or separate coffee reveal cards. Cards use one fixed 3:4 portrait layout (90 × 120 mm at 100%); resize using Scale in the browser print dialog. **Use event theme** applies the event colours and heading font; turn it off for plain white cards. Reveal cards contain sample identity and roaster, then producer (the existing Coffee name), origin as entered, process, varietal and tasting notes. Altitude, country and continent fields are excluded. Empty optional details are omitted. Overfull cards show a warning and disable the print button until the text is shortened. Enable background graphics for themed cards. Blind labels contain no coffee answers.
- **External question blocks → Add written question:** defaults to optional, unscored text. It submits with the form and adds zero points. Automatic text marking remains a separate option.

## Verification boundaries

Browser tests mock cloud responses. Isolated PostgreSQL tests exercise the real migrations, scoring, permission checks, compact display updates and concurrent 60-participant submission waves. They do not measure hosted Supabase Auth limits, real phones, printer hardware or venue Wi-Fi. No production participant traffic or test emails are generated.

## Focused cleanup

Removed the abandoned accuracy-axis helper and its obsolete CSS, the unused standings paging argument and a palette constant superseded by the theme registry. The scoring reference function remains because it supports contract tests. Compatibility migrations and active legacy RPC helpers are retained because saved events still depend on them. TypeScript's strict unused-local/parameter checks pass across the project. No new runtime dependency is added; only the thirty selected licensed SVG files are shipped.
