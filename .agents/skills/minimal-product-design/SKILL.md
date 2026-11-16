---
name: minimal-product-design
description: Design or refine Jon's web interfaces with restrained typography, coherent spacing, clear controls and accessible mobile layouts. Use for frontend layout, themes, UI critique and visual polish; not for backend-only tasks.
---

# Minimal product design

Read [the preference brief](references/design-brief.md) before visual changes. Match the project's established brand and requested scope. Treat a tiny correction as a tiny correction.

1. Identify the surface: operational editor, participant phone, projector, print or marketing page. Establish the primary action, content hierarchy, actual audience and constraints before styling.
2. Prefer existing PRODUCT.md, DESIGN.md and tokens. If absent, document a short design direction in DESIGN.md: font, type scale, colors, spacing, radii, density, interaction states and motion. Record proposed decisions as proposed; do not claim an unseen visual inspection.
3. Choose one coherent design language per surface. Use Material's clear states and familiar interaction patterns, Apple's restraint and legibility, or Fluent's orderly density as references. Do not combine every system's decorative treatments. Minimalist/brutalist character should come from grids, typography and honest structure while retaining accessible controls.
4. Preserve the existing font; Studio prefers Lato. Avoid an unsolicited display-font change. Use a compact app heading scale and readable body/supporting text. Keep labels, values, scores and explanations distinguishable. Restrained hierarchy is not tiny or low-contrast text.
5. Use a consistent spacing rhythm and alignment anchors. Group related controls; expose the enable switch and important status even when details are collapsed. Give each region a clear primary action; avoid repeated controls, repeated labels and icons without a job.
6. Prefer flat rows, whitespace and separators to nested cards. Avoid default gradient heroes, glass panels, gratuitous pills, icon tiles over every heading, oversized headings and decorative dashboards. Use these treatments only when they serve the explicit brief. Saturated event themes and deliberate gradients remain valid when requested; preserve theme cohesion and contrast.
7. Preserve keyboard access, visible focus, meaningful labels, adequate hit areas, disabled/error/success states and reduced-motion support. Color may reinforce a state but must not be its sole signal.
8. Verify the rendered result at actual target sizes: narrow phone, desktop editor, 16:9 projector and physical print dimensions as applicable. Inspect long content, empty/error/loading states, overlay clearance, zoom and overflow. A DOM assertion alone cannot establish good appearance. State a missing browser or device check.
9. Report specific visual findings and fix within scope; avoid speculative restyling. Update DESIGN.md only for durable design decisions, and update the handoff if the workflow changed.

Use web-interface-review for an accessibility/interaction pass and React/Supabase guidance for implementation concerns. A design skill is not a reason to replace the project's component library or add dependencies.
