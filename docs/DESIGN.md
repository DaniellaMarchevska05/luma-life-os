# Luma — the everyday edit

## Reference-led overhaul

The current design follows the user's 23 JPEG references in `Downloads/daniinspoos`, inspected individually on 11 November 2026. The earlier sage wellness direction was a mismatch: implementation began without locating the supplied inspiration. This redesign replaces that visual language while preserving the application workflows.

The references are a romantic fashion-editorial scrapbook with selective Y2K chrome and celestial light:

- `it girl.jpeg`: strong black serif typography, oversized blush calligraphy, stars, newspaper rules, and deliberate hierarchy.
- `_ (11).jpeg` and the social-feed visual board: satin bows, pearls, lace, milk-white/blush stationery and layered cutouts.
- `780600547958261033.jpeg`: perfume tickets, delicate frames, perforation, soft paper shadows and short script accents.
- `JIII Atelier _ by Yumi Nakaji.jpeg`: airy pink/lilac/pearl light, sculptural reflective materials and asymmetric compositions.
- `Сохрани идею для бренда.jpeg`, `Raasiel.jpeg`, and `siren.jpeg`: iridescent materials, dark reflective details and small celestial highlights.
- `2027.jpeg` and `_ (9).jpeg`: personal calendar organization, collected objects, delicate paper and scrapbook composition.

These references guide composition and material choices. Their photographs, celebrity portraits, lyrics, brand identities and third-party artwork are not bundled into the application.

## System

- **Mode:** visual overhaul. Existing API contracts, persistence, forms, voice approvals, navigation and focus recovery remain functional.
- **Palette:** milk paper `#fffcfd`, blush `#f5e3e9`, near-black plum ink `#292329`, dusty rose `#a35473`, fine paper rules `#dfcdd5`. Iridescent accents stay concentrated in artwork and a subtle focus background.
- **Typography:** Cormorant Garamond supplies editorial display type; Great Vibes supplies the short wordmark and welcome accent; Manrope keeps interface controls and longer text readable. All fonts are locally served under OFL licenses.
- **Composition:** a contrasting serif/script welcome and original satin/chrome emblem, a daily date-and-progress strip, a slim assistant action, varied working panels, and layered paper notes. Strong ornament lives around content rather than behind controls.
- **Materials:** original transparent chrome-heart/satin-bow/pearl artwork; fine double rules, ticket notches, perforation, shallow paper shadows and translucent note tape. Notes retain their selectable paper colors.
- **Interaction:** brief press/hover feedback, visible rose focus outlines, reduced-motion support, keyboard note positioning, mobile stacked notes and a compact mobile assistant launcher.
- **Readability:** body data and progress labels use dark text; short script is decorative display only. Decorative artwork and pseudo-elements cannot intercept pointer input.

Design calibration: visual variance 7/10, motion 2/10, information density 6/10, asset dependence 7/10, reference fidelity 9/10. These are design targets, not automated quality scores.

## Coordination and validation

Herdr frontend owner changed the App composition and font imports; the lead owned all CSS, artwork, extension styling, documentation and browser acceptance. The backend owner performed independent read-only visual/accessibility review. Shared functional contracts and test ownership prevented concurrent data cleanup.

The design skills informed the overhaul, typography, interaction polish and browser review. The user's reference direction takes precedence over generic skill prescriptions that forbid script/serif combinations, italics or iridescent materials. The user's existing instruction to work autonomously supersedes optional confirmation checkpoints.

Before completion, inspect fresh desktop and mobile screenshots after the application, fonts and artwork are ready. Run the existing Playwright workflows to check task CRUD, note dragging/reload/editing, approval handling, focus persistence, responsive navigation and the extension. Record actual results in `VERIFICATION.md`.
