# Host-only signup and login protection

Participant anonymous sign-in is unchanged: no CAPTCHA, organiser approval, host endpoint or extra Vercel request is added to joining a tasting. Supabase's built-in Auth limits still apply; this is not an unlimited sign-in service. The 60-caller isolated tasting harness verifies joins, twenty-coffee answer submissions, duplicate receipts and published results after the host changes.

## Configure later

1. Create a Cloudflare Turnstile widget for `studio.loudcoffee.co`. Put its site key in Vercel as `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and secret in `TURNSTILE_SECRET_KEY`. Redeploy. Existing host forms then use the challenge; participant forms do not. Do not enable Supabase's project-wide CAPTCHA setting.
2. For public host signup, add `SUPABASE_SERVICE_ROLE_KEY` as a **server-only** Vercel variable. It is never returned to browsers. The public project URL/key must identify the same Supabase project as that server key. No service key is needed for ordinary events or existing allowlisted hosts.
3. Enable email confirmation and configure custom SMTP/allowed redirects in Supabase. Rehearse confirmation delivery and host sign-in using a test organiser. Do not enable public signup with auto-confirmed emails.
4. Only after the preceding setup is verified, set Vercel `HOST_REGISTRATION_ENABLED=true`, enable `quiz_private.host_registration.enabled` as an administrator and redeploy. The database gate remains disabled in this release. Keep it closed until delivery and real challenge checks succeed.

The signup entry is always visible. Before these settings are ready, its form explains that registration is being set up and disables account creation; existing hosts can sign in normally without configured Turnstile keys.

## Enforcement

`/api/host-auth` accepts same-origin POSTs only, limits input to 8KB, and verifies the challenge's hostname and `host_login`/`host_signup` action through Cloudflare. Responses are not cached. Failed/consumed challenges are reset; provider failures fail closed. Signup is additionally gated by a server environment switch and server-only key. The confirmation email uses Supabase's configured mail service.

After a valid signup, only the server writes `app_metadata.host_registration_verified`. The database requires that protected flag, a confirmed non-anonymous identity and the administrator-controlled registration gate, or the existing confirmed host allowlist. Calling public Supabase signup directly or setting similarly named profile metadata cannot grant organiser access. Duplicate-email signup responses do not attest an obfuscated identity. Never use `user_metadata` for permissions.

This protects the application's host forms and organiser access. The direct public Supabase Auth API retains its own rate limits; this application endpoint is not a project-wide firewall for password authentication. Anonymous Auth remains available deliberately. Turnstile keys, real SMTP delivery and 60 hosted GoTrue sign-ins require a separate live rehearsal; isolated fixtures and mocked cloud/browser checks cannot establish those properties.

## Branding and release

The webpage headers retain the previous symbol plus SlurpsUp wordmark. The browser favicon is generated at build time from the supplied Sydney SVG on a lavender background so its white artwork remains visible in light browser tabs. It adds no Supabase request or per-participant runtime rendering.

Apply `verified_host_registration` after isolated validation, before enabling the optional public registration switches. Existing host allowlist entries and hosted events remain compatible. Tests reject profile-metadata privilege escalation and anonymous host access, while allowing explicitly attested confirmed organisers when the gate is enabled.
