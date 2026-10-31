# Granular tasting points

The setup's points section opens by default.

- **Coffee questions & points:** set the default award for each enabled identification question. In **Options & answers**, each choice has **Points if correct**. Blank means use the question default; zero is a deliberate zero-point award. Overrides stay attached to option IDs when choices are renamed or coffees are reordered.
- **Matching points:** **Points per correct match** is the default. Each coffee underneath can override it; clearing that field restores the default. The override follows the coffee identity, not its position or sample letter.
- External multiple-choice questions use the same per-option controls in **Edit question**. Automatically marked written questions retain their question award; optional unscored responses remain worth zero.

All values are whole numbers from 0 to 1000. An incorrect or unanswered choice earns zero, regardless of its option value. Option awards replace the default rather than adding to it. Disabled questions award nothing. Earliest final submission still breaks ties. Coffee ratings remain separate from scored points.

Existing configurations without overrides retain their previous scores. Hosted runs keep their configuration snapshot; editing a reusable setup affects its next run. No saved setups, submissions, or existing scores are rewritten by the migration.

## Release order and verification

Apply `supabase/migrations/20261031002846_tasting_granular_points.sql` before releasing or using the new editor, including previews connected to production. It extends validation, authoritative scoring and the public coffee-bank projection. All functions remain private with an empty search path; the new helper has no public execute grant. No tables or policies change. The public sample mapping and answer keys remain private. Participant payloads still contain guesses only.

The previous application release (`e58d50743505329f081298297e446d314d43d813`) remains compatible with the database defaults. A client rollback leaves the additive SQL in place and does not recalculate scores; avoid editing setups with new overrides through the older editor, which does not expose those controls.

Run `npm run typecheck`, `npm test`, `npm run build`, `npm run test:browser` and `npm run test:database:local`. The SQL suite exercises defaults, independent overrides, zero, invalid inputs, private keys, immutable snapshots, server-authoritative submission, published results and duplicate receipts. Browser checks mock cloud responses; they verify saving, reloading, clearing overrides and mobile layout, not hosted latency.
