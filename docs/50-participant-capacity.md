# Answer review and 50-participant hosting

Target: 50 participants in one event, plus host/controller/projector. This is not a guarantee for 50 separate events or unlimited fresh sign-ups at the same instant.

## Participant feedback

Published answer forms show a green Correct or red Incorrect marker above the submitted response, colour that response, and show the correct choice below. Blank/unsubmitted answers have a neutral marker. Coffee-card headers count correctly answered attributes (or 1/1 for matching). Unscored text is excluded. Existing scoring and publication privacy remain authoritative on the server; no extra request is made to calculate these display counts. Legacy built-in answer keys remain readable.

## Request budget

A browser calls Supabase directly. Vercel serves the application and assets; answers do not invoke a separate Vercel API function. Supabase HTTP requests use its managed database pool, not one dedicated Postgres connection per participant.

| Scenario, 50 visible participant tabs | Approximate periodic participant RPCs/second |
| --- | ---: |
| Tasting answering | 3.3 |
| Tasting waiting to start | 5 |
| Published tasting results | 0 |
| Live quiz, Realtime connected | 10 |
| Live quiz, Realtime unavailable | 20 |

Host/projector quiz checks remain about once a second during timed phases; tasting host/projector checks remain every five seconds. User actions, section changes and phase transitions add requests. Polling is staggered by ±20%; simultaneous focus/online/broadcast notifications are coalesced and spread over 100–500ms on phones. Transition checks have at most 300ms extra jitter; this never changes the server's scoring or submission deadline.

Background tabs make no automatic status requests and refresh on return. Published tasting phones stop automatic polling entirely. Error retries back off. A fresh sign-in is shared by concurrent callers in one browser; stored sessions are reused, and a 429 prevents further signup attempts from that browser for one minute. Returning tasting participants skip a redundant information request.

Forms and ratings remain one atomic submission; local drafts/notes generate no network writes. Submission retries return the original receipt. Ordinary answer saves do not broadcast each vote to every player. Live quizzes use one private Realtime channel per non-display tab; tastings do not open channels. Aggregate tasting charts remain restricted to host/projector/result reports rather than every participant. Database lookup, response uniqueness and standings indexes are already present in the hosted schema; no schema rewrite or new index was needed.

Private gallery links are batched (up to 100 paths per request), deduplicated while in flight, and cached below their expiry, separately for each role/bucket. Cache size is bounded. Image downloads still consume storage bandwidth; batching signatures does not eliminate those bytes. No new dependencies or Vercel functions were added.

## Shared Wi-Fi sign-ins

Supabase's anonymous-auth guide documents a default limit of 30 new users/hour/IP. The organiser reports changing Anonymous sign-ins to 3,600/hour for the event. This setting cannot be independently inspected with the connected tools. The Auth rate-limit guide also describes a 30-request IP token bucket: raising the hourly refill rate does not remove the burst bucket. With an otherwise full bucket at 3,600/hour, 50 new devices on one public IP may need roughly 20–30 seconds to join. Open registration before starting; previously signed-in browsers normally do not create another user. Mobile carriers can also share a public IP.

Sources: [anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous), [Auth limits](https://supabase.com/docs/guides/auth/rate-limits), [Realtime pricing](https://supabase.com/docs/guides/realtime/pricing). The published Free allowance is 200 peak Realtime connections and 2 million messages/month. Other events/tabs count too; project quotas, current usage, shared-network throttling, free-project suspension and venue reception can still interrupt an event. The app retains polling fallback if Realtime disconnects. Use a short rehearsal with real phones on the venue network.

## Verification and limits

`QUIZ_CAPACITY_CHECK=1 npm run test:database:local` creates a disposable PostgreSQL 17 container with no network. Nine 60-caller waves exercise tasting joins, active status pings, twenty-coffee/six-attribute submissions, duplicate form receipts, published reviews, quiz joins, quiz answers, duplicate answers and result reads. The submission wave adds eight overlapping status polls and four presenter actions. Assertions check all 60 scores/tallies, the presenter state, automatic reveal, retries and no double awards. The 31 October run completed each wave in approximately 2.0–3.2 seconds including Docker/psql process startup; these are not hosted latency benchmarks. See [the dated readiness report](event-readiness-2026-10-31.md) for results and remaining live-network checks.

The harness uses actual migrations/RPC functions but infrastructure stubs for Auth, Storage and Realtime. It does not send a production load test or verify 50 hosted sign-ins, PostgREST scheduling, free-tier CPU/network latency, Realtime fan-out, or venue Wi-Fi. Browser tests check feedback, hidden/published polling, resumption, media batching and the existing host/participant flows. Do not describe this evidence as a live 50-phone rehearsal.

Release: feature PR; no database migration, data rewrite, scoring change or new credentials. Previous working app commit: f4a9c2c3da5074575fd9244782f3734845045057. Rollback is an application rollback to that revision. Existing decks, runs and entries remain unchanged.
