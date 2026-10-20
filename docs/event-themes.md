# Event themes

Choose an event theme in **Deck style** for presentations or **Event** in tasting
setup. It styles participant phones, previews, venue displays and newly published
results pages. Studio and host controls retain their normal appearance.

An event stores only its theme ID. Hosting freezes that setting with the event
content; editing a reusable setup does not change a running event. Events without a
theme and unknown future IDs use the existing Studio appearance. Explicit deck and
slide colours, images and graph colours take priority over theme defaults.

## Add a theme

1. Add an entry to `src/themes/presets.json` with a stable lowercase ID (up to 48
   letters, digits and hyphens; first character must be a letter).
2. Provide the same semantic tokens as the existing presets, five chart colours,
   a name and the light/dark setting. Preserve at least 4.5:1 contrast for body text,
   muted text and text on accent/selected surfaces.
   `headingFont` optionally selects a locally loaded heading font. Body and answer
   text use self-hosted Lato; Halloween headings use self-hosted Creepster (both OFL).
   Their licence notices are distributed under `public/font-licenses/`.
3. Add optional passive SVG decorations under `public/themes/<id>/` and reference
   their paths, positions and sizes in the preset. Keep artwork away from controls
   and avoid scripts, external image references and large embedded images.
4. Run the theme unit checks and inspect phone forms, result cards, coffee-reference
   overlays, projector slides and reduced-motion mode.

The picker and renderers read the registry automatically. No new database enum,
renderer branch, request or subscription is needed. Assets are served by the app,
not stored in Supabase. Retain old IDs while saved events still reference them.

## Processing answer keys

In an identification tasting, **Options & answers** opens the choices and correct
answer together. Choose the coffee with **Answer key for**, then tick the correct
choice beside its text. Coffee-specific questions retain independent keys and can
be limited to selected samples.

For a custom question, choose **Separate block · answer once** to give it a block
title and place it before the coffees, after a sample or at the end. Questions with
the same block title and position appear together. These keys live separately from
coffee keys and remain private until reveal. Their points are awarded once, without
affecting coffee accuracy charts. Drafts and the final submission include both kinds
of answers in the existing request; no extra polling or submissions are needed.

## Coffee results

Accuracy uses one stacked count bar per sample: correct in green and incorrect in
red, ordered by sample label with a shared numbered scale. Favourites rank by net
points, share places on ties, and show medals for positive top-three places. Neutral
coffees have no medal; negative totals get progressively redder, slightly smaller
cards. The charts reuse existing server summaries and add no polling.

The additive event-theme migration must be applied before releasing the client.
It replaces existing validators and public projections without changing tables,
policies, scoring or stored event content. The preceding client can still run after
this migration; an application rollback does not require removing theme metadata.
