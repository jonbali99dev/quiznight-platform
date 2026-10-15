# Special rounds and presentation refinement

Deliver one compatible bulk release on `main` after focused checks. Previous
working revision: 466d697cf4978bf6bcc2eacac200873bdb78684b.

Acceptance criteria:
- Stable two-screen preview geometry across pointer movement and phase changes.
- Native phone information, contained varied characters and optional compressed photo.
- Square venue canvas, transparent leaderboard, moving chart tally/answer markers,
  map tally in a reserved strip, compact grouped editor and notes below the canvas.
- Deck sponsor logos remain in reserved bottom corners without covering controls.
- Sensory workflow: intro, multiple-choice form with per-item points, results and
  round leaderboard. One atomic submission; correct answers hidden until results;
  scores join the combined competition only after reveal.
- Pour workflow: intro, bounded photo submission, numbered gallery, ranked first/
  second/third ballot excluding own pour, host crowd tie-break, ordered results.
  Adjustable starting award and drop, default 10,000 / 1,000. No negative awards.
- Existing decks, sessions, scoring and recovery remain compatible. No per-answer
  broadcasts. Use small change counters for polling, cached private image URLs,
  browser resizing and server-enforced media limits/ownership.

Verification: type/unit checks per batch; browser geometry and participant/host
regressions; isolated Postgres migration and scoring/privacy/retry tests; final
production build/browser suite; preview, then main and deployed revision check.

Release order: apply `20261015105024_special_rounds_media.sql` after isolated
validation, verify rollback-only hosted fixtures, then merge the checked feature
branch and verify its production deployment. Existing quiz and live-event rows
are preserved; the old client remains compatible. A code rollback to 466d697
can retain the additive schema, but old clients cannot edit the new round kinds.
No existing decks or sessions are converted automatically.

Validation scope: browser checks use mocked cloud transports; SQL checks exercise
the actual authorization/scoring dispatcher against isolated PostgreSQL and then
hosted rollback fixtures. Real phones, camera/browser variations and venue Wi-Fi
remain rehearsal checks. Native emoji appearance varies by operating system.

Resource bounds: one atomic form or ranked ballot per team; no submission
broadcasts; only hosts reload full state when round revision changes. Private
photo objects have deterministic per-team slots. Signed URLs are cached by role.
Twenty-five 180 KB pour photos total at most 4.5 MB for one uncached gallery load;
loading that gallery on twenty-five phones can total about 112.5 MB before caching.
Free-plan storage and egress limits still apply.
