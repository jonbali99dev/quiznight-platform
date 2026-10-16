# Phone-first cupping events

Requested outcome: an organiser can configure and run a 30-minute tasting without
a projector. Participants join with name and unverified email, complete a mobile
form, and submit once. Optional presentation results remain available.

Confirmed decisions:
- Coffee matches may repeat. Warn about repeated selections before final submission,
  but allow the participant to submit them.
- Personal notes and temporary card guesses are private to the participant. They
  stay in browser storage and never enter scoring requests, organiser views or exports.
- Organiser access stays unchanged. Setup should be clear to another event organiser;
  invitation/account-sharing features are outside this update.

Acceptance criteria:
- Two templates: process identification and matching a blind sample to a coffee bank.
- Identification: sample letters/numbers, washed/honey/natural, independent traditional/
  advanced fermentation, optional country or continent, optional altitude threshold.
- Matching: ordered sample rows, pastel coffee selections, three-line personal notes,
  accessible left-opening coffee-reference drawer with two-column cards and short
  scratch guesses. Narrow layouts preserve readability and keyboard operation.
- Fixed adjustable points, then earliest server-recorded final submission. No speed
  bonus, no answers/individual scores revealed before the organiser publishes results.
- Shared event deadline (default 30 minutes). Joining remains open during the window;
  everyone currently answering never closes the event early.
- Final submission is atomic/idempotent and locks guesses. Warn about unanswered
  fields and repeated matching choices. Private notes remain editable afterward.
- Emails stay private to the organiser and participant. Unverified email is contact
  information, not proof of identity or a recovery credential.
- Correct mappings are absent from participant payloads. Coffee-bank IDs and blind
  sample IDs are independent; bank ordering must not expose the answer mapping.
- Reusable configurations, clear draft/open/closed/revealed controls, phone-friendly
  organiser dashboard, CSV results and optional full-screen results display.
- Existing quizzes, sensory forms, pour rounds and saved events remain compatible.

Implementation: dedicated tasting configuration/state and scoped tables behind the
existing checked RPC. A T-prefixed six-character code cannot collide with the existing
hexadecimal quiz codes. Reuse the current host identity, media-independent components
and ranking renderer. Ordinary deck APIs remain compatible.

Efficiency: local drafts and notes, one final scoring save, no answer broadcasts,
small periodic status checks instead of one-second quiz polling. Server time and
stored submissions determine closure/ranking without a background job.

Verification: configuration/scoring tests; isolated migration and actual RPC tests for
ownership, redaction, deadline, retries, email privacy and ranking; narrow/mobile browser
checks for setup, reference drawer, duplicate warning, refresh and private request bodies;
production build, full regression suite and hosted rollback checks before release.

Release: feature branch and preview, additive migration before client deployment.
Previous working application: 6c2f908362b523617ee5c1fb1fbccb297836b995.
