# Event hosting release review

The review incorporates the existing `feat/event-hosting-polish` commits (ending at `e5e95402b5862b0cc81aea5b4fcfeeb171eb3daa`) without rewriting that branch. Its source tree was recovered exactly as `755163a8072a07b3da1ba20099549313f8807455`. The two October 25 branding/registration migrations were already applied to the hosted project; they remain unchanged.

## Changes and compatibility

Coffee rows support pointer/touch drag handles, keyboard Space/arrow reordering and the existing move buttons. Reordering preserves sample IDs, answer keys, reference coffee IDs and native expanded/collapsed state. Presentation section selection uses the same helper in host, venue and preview.

Favourite totals use hearts/broken hearts; the top-three numbered medals occupy their own header column and decrease in size. Event thumbnails show a themed coffee list. The Sydney SVG is the complete main brand image. Partner logos appear beside it on the tasting projector and at the bottom of participant forms. Uploads accept SVG/JPEG/PNG/WebP, rasterize locally to WebP at 480px/60KB maximum, and use a dedicated public logo bucket. Public branding does not make participant uploads public. No additional polling, broadcast or Vercel request handler was introduced.

Tasting navigation warns about unsaved edits and offers Save and leave, Keep editing or Leave without saving. Failed saves and edits made while a save is in flight keep the creator open. Browser refresh/close uses the browser's standard warning, which cannot contain a custom Save button. Fresh unchanged setups are clean; recovered local unsaved drafts remain dirty. Quiz decks retain their existing autosave/exit protection.

## Capacity evidence

The isolated PostgreSQL 17 harness applies every actual migration, exercises existing RPC/security suites, then launches eight synchronized waves of 60 callers. All eight passed: tasting joins, twenty-coffee/six-attribute submissions, duplicate form receipts, published phone reviews, quiz joins, simultaneous answers, duplicate answer receipts and result reads. Final totals were 60 submissions, 120 fixed points for every tasting entry and 1,000 points for every correct fixed-score quiz answer; retries did not award twice. Each wave took 4.16–6.86 seconds including Docker and psql startup. These timings are not Supabase latency benchmarks.

Auth identities are fixtures in this harness. It does **not** verify 60 GoTrue signups, PostgREST scheduling, hosted free-tier compute, Wi-Fi or mobile reception. No production load or bogus accounts were generated. Existing browser checks mock cloud responses, separately checking client request throttling and retry behaviour.

## Anonymous accounts and event preparation

The hosted project currently had 8 anonymous accounts and 10 Auth users total at review time. Anonymous sign-ins create real persistent Auth users; they consume database space and count as monthly active users when active. Reusing a browser session avoids another identity. Supabase's published Free quota is 50,000 MAU; 60 attendees alone are far below that allowance. No accounts were deleted because device recovery and historic event ownership can depend on them.

The organiser previously reported setting anonymous sign-ins to 3,600/hour/IP. That dashboard setting cannot be confirmed using the available project tools. A separate burst bucket and shared venue IP can still delay a simultaneous wave of fresh signups. Open joining before the activity and allow at least a minute; rehearse using several fresh phones on the venue Wi-Fi. Submission deadlines and scoring remain server-authoritative.

Sources: [anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous), [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits), [MAU quotas](https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users).

## Security and public organiser signup

This is the historical release review. For the subsequent host-only protection design and activation steps, use [host authentication setup](host-auth-setup.md); Supabase project-wide CAPTCHA stays off for participants.

The hosted registration gate was verified disabled. Existing host checks require confirmed, non-anonymous identities and the allowlist (or the administrator-controlled registration gate). Editable `user_metadata` only supplies the greeting; it grants no permissions. Private tables have RLS and no permissive policies intentionally: checked private RPC functions supply access. Anonymous Storage/Realtime policies check event membership and ownership rather than granting general access.

The production dependency audit flagged critical advisories against Next.js 16.4.0. Next.js is now pinned to patched 16.4.3, and the repeat production dependency audit reports zero known vulnerabilities. See [SVG image optimisation advisory](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [Server Actions advisory](https://github.com/advisories/GHSA-p3m5-59mp-jv5r) and [cache advisory](https://github.com/advisories/GHSA-673q-mjm6-r5xr).

Supabase advisors reported leaked-password protection disabled, intentional anonymous event policies, informational private-table RLS notices and low-impact index/primary-key suggestions. Existing indexes were retained; no speculative index or database rewrite was added. See [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) and [RLS advisor explanation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).

Public signup remains staged pending Turnstile, email confirmation, custom SMTP and redirect verification, with per-organiser upload/storage budgets before broad public access. Supabase CAPTCHA affects anonymous sign-in and other Auth flows too: the staged signup-only challenge does not make globally enabling CAPTCHA safe for competitor joins. The gate must remain disabled until all affected flows supply CAPTCHA tokens and pass a rehearsal. This release does not enable public registration or change Auth settings.

## Release order and rollback

Validate the new event-logo bucket/policies locally, apply only `event_logo_uploads` to production, verify the public bucket's WebP/60KB limits and owner-only write policies, then release the tested app through a feature PR. The two earlier branding/registration migrations must not be reapplied or renamed. Previous working main is `904d1ac37471273ba61f77de8b50e801dd4d78af`. Rolling the app back is safe: the additive logo bucket and older branding migrations can remain; do not delete uploaded assets during rollback.

Verified additive hosted logo migration: `20261025144611_event_logo_uploads.sql`; public WebP-only bucket, 60KB maximum, owner-only INSERT/SELECT/DELETE policies. Original two hosted migrations were preserved byte-for-byte.
