# Live session review — 14 October 2026

The review covered the public RPC and callers, host/participant identity, private
media and realtime authorization, scoring and closing races, recovery, input
validation, client rendering, dependencies, session refreshes and image requests.

## Changes

- Answers no longer broadcast a refresh to every participant. Join and private
  score-adjustment traffic also no longer generates room-wide notifications.
- New automatic sessions use small progress responses while answering. Full state
  is fetched on phase/slide/attempt changes; hosts also fetch when their response
  count or roster changes. Whole decks are included only in the first host state.
- One in-flight refresh per screen, lower background/finished-session frequency,
  retry backoff and cleanup prevent overlapping loops and stale state updates.
- Standings aggregate points once before ranking, instead of repeating correlated
  totals for every entry. Existing indexes support entry and attempt lookups.
- The server snapshots eligible entries at question start. Late joiners answer the
  next question; hosts can exclude departed teams without deleting their scores.
- Timings come from stored deadlines and accepted responses. Everyone finishing
  closes early, with a two-second marker then three-second tally reveal. Correct
  answers and individual points stay private until the last stage. No background
  job or awake host browser is required to calculate the authoritative phase.
- Recovery is owner-authorized, uses a random single-use UUID expiring after ten
  minutes, and reassigns the same entry. Answers, avatar, rank and adjustments remain
  attached to that entry. Old-device RPC access is checked again on every request.
- Twenty-four locally generated SVG characters use Fun Emoji by Davis Uche via
  DiceBear 9.4.0. Artwork is CC BY 4.0; upstream notices accompany the assets.

## Security findings

No runtime dependency advisory was reported by `npm audit --omit=dev` at review.
No privileged keys, dynamic code execution or unsafe HTML rendering were found
in application source. Public publishable keys are intentional. Uploads are
restricted to JPEG/PNG/WebP/GIF up to 8 MB; team identity uses a built-in character gallery or private compressed photos. Team uploads are bounded to one avatar path and one photo path per round, with a WebP-only 180 KB bucket limit and membership/ownership policies.
Private database tables remain unavailable through direct client table access.

Supabase advisors reported intentional deny-all RLS on eight private tables and
anonymous-user policies for session-scoped realtime/media access. These policies
check actual event membership; anonymous login alone grants no access. Leaked
password protection is disabled on the project's Free plan, where that feature
is not included. Relevant references:

- https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- https://supabase.com/docs/guides/database/database-advisors?queryGroups=lint&lint=0012_auth_allow_anonymous_sign_ins
- https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

## Release and limits

Apply `20261014205425_automatic_flow_team_recovery.sql` before the client release.
Apply the subsequent `preserve_roster_completion_marker` correction as well.
Older events keep their manual flow; newly created events enable the automatic
sequence. Existing decks, answers and scores are preserved. Previous working
application commit: `dac17364acff3f1150f011d5e8c9d1a54c82702f`.
A client rollback can retain this additive database migration.

Browser tests mock cloud calls; local and hosted rollback SQL checks exercise
actual RPC permissions, snapshots, reveal privacy and recovery. These checks do
not establish a simultaneous-player capacity or venue network reliability.
Supabase's anonymous-sign-in IP limits and plan quotas still apply. This review
reduces avoidable work; it does not guarantee every future input or traffic load.
