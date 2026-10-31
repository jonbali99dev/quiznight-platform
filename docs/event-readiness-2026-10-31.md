# Event readiness check — 31 October 2026

Scope: a single 50+ person tasting, with organiser and projector, using the existing production database contracts. Granular-points PR #21 is deferred and is not included in this work.

## Feature changes

- The existing **Full processing description** field is now available in both coffee matching and processing identification. It accepts up to 400 characters and multiple lines. It describes the coffee; the Processing/Fermentation answer selectors still control marking. Identification phones receive the description only in the published reveal.
- **Participant instructions** explains where guidance appears: registration, tasting and submission/results waiting. Registration now preserves line breaks like the tasting form.
- **Presentation & reveals → Waiting & tasting message** reuses the existing intro field. The message appears on both Join and Progress projector screens while people taste or wait. A blank message falls back to participant instructions. Text uses the selected event theme.
- Save before hosting a new run. Existing hosted runs retain their snapshot; editing a reusable setup does not change an event already in progress.

No migration, scoring change, new dependency, credentials or production configuration change is required.

## Isolated burst check

Command: `QUIZ_CAPACITY_CHECK=1 npm run test:database:local`.

All actual migrations and RPC contracts ran in a disposable PostgreSQL 17 container with no network. Auth/Storage/Realtime interfaces are local stubs. The fixtures are isolated; no production users, events or submissions were created.

| Wave                          | Result | Batch duration |
| ----------------------------- | ------ | -------------- |
| Tasting joins                 | 60/60  | 2.88 s         |
| Active tasting status pings   | 60/60  | 2.11 s         |
| 20-coffee submissions         | 60/60  | 3.15 s         |
| Duplicate submission receipts | 60/60  | 2.09 s         |
| Published phone reviews       | 60/60  | 2.51 s         |
| Quiz joins                    | 60/60  | 1.98 s         |
| Quiz answers                  | 60/60  | 2.20 s         |
| Duplicate quiz receipts       | 60/60  | 2.19 s         |
| Quiz result reads             | 60/60  | 2.16 s         |

The submission wave also ran eight overlapping participant pulses and four presenter actions. All twelve succeeded, all 60 stored scores were correct, totals remained 60, and the presentation action persisted. Duplicate submissions did not overwrite answers or award points twice.

These durations include Docker/psql startup, represent local batch completion, and are **not hosted latency measurements**. The checks bypass GoTrue, PostgREST pooling, browser HTTP, real wireless devices and venue networking.

## Read-only hosted checks

The connected Supabase service reported project `howitpmhylqhqnuhbiwi` as `ACTIVE_HEALTHY` in Sydney, running PostgreSQL 17. The Vercel production deployment reported `READY`, source `644abd3f3a608888efda5c387ebd9073ce2f524a`, with both production aliases including `studio.loudcoffee.co`.

The rolling 24-hour logs sampled during this task included 5,754 successful `quiz_api` requests and successful Auth token/user requests. The returned RPC/Auth status summary had no 429 or 5xx responses. Logged application rejections were **Tasting not found** and **This setup changed in another window. Reload it before saving.** No fatal database failures appeared in the error-severity query. This is historical service evidence, not an intentional hosted load test; counts change as requests arrive.

Direct fresh HTTP probes to the app and Supabase were blocked at the workspace's outbound proxy (`CONNECT 403`). That denial came from the workspace network policy, not from the app. Consequently, this run does not verify fresh browser-to-production round trips or anonymous sign-in bursts. No hosted Auth settings were changed or independently verified.

## What remains before the event

1. Rehearse joining, refreshing, submitting and publishing from at least two physical phones on the actual venue network, with the projector open.
2. Confirm the project's anonymous sign-in limits in Supabase. The existing capacity notes record an organiser-reported hourly increase, but the connected tools cannot confirm the current Auth configuration. A shared-IP burst bucket can still stagger fresh sign-ins even when the hourly allowance is high. Open registration early.
3. Close stale tabs/links to deleted events. Avoid editing a setup from multiple windows; the logged revision conflicts deliberately protect against overwriting newer work.

The local submission/poll/action burst checks passed. Hosted Auth capacity and venue Wi-Fi remain unverified, so this report does not guarantee that 50 fresh phones can all connect instantly.
