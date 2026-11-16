# Studio design direction

Recorded: 16 November 2026. This file distinguishes code observations from design intent; no new visual inspection was performed while installing skills.

## Existing source facts

src/app/globals.css defines Lato/Arial/sans-serif, paper #f8f7f2, ink #272622, muted #77766d, line #e1e0d7, lavender/violet and lime accents, and a 16px shared radius. Event themes may override colors and heading styling. Preserve these tokens until a requested design change establishes replacements.

## Intent for future changes

Use the minimal-product-design skill. Preserve Lato, compact operational controls, clear hierarchy and accessible state feedback. Reuse existing components; do not adopt a new UI library solely because a general skill prefers one. Use consistent themes across authoring, participant, projector and print while retaining their distinct layout roles.

Keep important toggles/status visible when detail panels collapse. Avoid repeated labels, decorative badges covering content, nested card clutter and tiny low-contrast metadata. Seasonal visual character is allowed when requested; it must not reduce readability.

Verify each changed role/view/theme at relevant phone/desktop/projector sizes. Print work must use physical dimensions and known holder clearance. A small fix does not authorize a redesign or unrelated cleanup. Consult the handbook's design preferences and feedback lessons for context.

