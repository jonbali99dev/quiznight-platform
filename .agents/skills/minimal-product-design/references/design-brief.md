# Jon's design preference brief

## Default direction

Build clean functional interfaces with deliberate typography, orderly grids and restrained ornament. Material Design, Apple HIG and Fluent are references for hierarchy, consistency and state behavior, not permission to copy proprietary fonts/assets or mix all visual treatments. Minimalist/brutalist means strong structure and clarity, not hostility or poor accessibility.

Use the existing brand font and tokens first. Studio uses Lato. Avoid choosing a conspicuous “designer” typeface to manufacture distinctiveness. In apps, use compact headings and legible supporting text; marketing/display/print may need different scales. Prefer one accent plus semantic state colors. Use a shared spacing scale (for example 4/8/12/16/24/32), consistent radii and repeatable control heights; honor established tokens where they differ.

## Evidence from Jon's prior corrections

- Overhead: settings and control/version operations became too complicated. Prefer explicit Publish Changes, a clear saved timestamp, and visible toggles on collapsed sections.
- Overhead: Metro needed one text line; overlaying content clipped the screen. Check real content bounds and provide deliberate resize/overlay behavior.
- Overhead: location text needed its own geometric alignment anchor, not approximate centering of a whole block.
- Studio: fonts looked generic; Jon asked for Lato. Preserve family consistency across editor, phone, projector and print.
- Studio/event output: headings and guide buttons were too large; repeated letters were unnecessary. Make hierarchy clear with less duplication.
- Studio: points text became white on white, icons lacked contrast, cards overflowed and phone results showed presentation layouts. Verify each role/view/theme separately.
- Studio: badges and decorations covered content; fixed headers obscured artwork; top-three cards needed consistent padding and sizing.
- Print: fixed 3:4 ratio, centered white text, larger useful labels and 1 cm bottom clearance were explicit requirements for that task. Preserve physical constraints for that product; do not apply 1 cm padding globally.
- Delivery: small fixes should remain small. Choose meaningful verification for the changed path instead of repeatedly running unrelated suites.

These are paraphrases of accessible project chats, not GitHub inline-review quotes. Seasonal saturated colors, Halloween decoration and rainbow effects were requested for particular events; they are not universal defaults or universal bans.

## Acceptance prompts

Before work: “Which surface, primary action and existing design tokens does this change affect?”
Before completion: “Can the intended user read the hierarchy and perform the action on the target phone/display/print layout without clipping, hidden controls or ambiguous status?”

