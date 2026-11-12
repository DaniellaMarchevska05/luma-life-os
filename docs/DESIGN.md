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
- **Interaction:** brief press/hover feedback, visible rose focus outlines, reduced-motion support, keyboard note positioning, a shared scrollable/zoomable note canvas at every viewport and assistant entry points in the header and footer.
- **Readability:** body data and progress labels use dark text; short script is decorative display only. Decorative artwork and pseudo-elements cannot intercept pointer input.

Design calibration: visual variance 7/10, motion 2/10, information density 6/10, asset dependence 7/10, reference fidelity 9/10. These are design targets, not automated quality scores.

## Coordination and validation

Herdr frontend owner changed the App composition and font imports; the lead owned all CSS, artwork, extension styling, documentation and browser acceptance. The backend owner performed independent read-only visual/accessibility review. Shared functional contracts and test ownership prevented concurrent data cleanup.

The design skills informed the overhaul, typography, interaction polish and browser review. The user's reference direction takes precedence over generic skill prescriptions that forbid script/serif combinations, italics or iridescent materials. The user's existing instruction to work autonomously supersedes optional confirmation checkpoints.

Before completion, inspect fresh desktop and mobile screenshots after the application, fonts and artwork are ready. Run the existing Playwright workflows to check task CRUD, note dragging/reload/editing, approval handling, focus persistence, responsive navigation and the extension. Record actual results in `VERIFICATION.md`.

## Usability refinement

The welcome composition now groups the heart closely with the heading and separates weather into temperature/condition, location and attribution. Shared spacing tokens use 4/8/12/16/24/32/48px; panel padding, headings, controls and grid gaps follow the same rhythm.

Notes default to 180px and all saved notes remain on both board views. The board supports scrolling, zoom, fit, finding a note, pointer movement and keyboard movement. Rectangle, rounded, circle/capsule and ticket papers share safe formatting and exact measured geometry. The editor provides Bold/Italic/Code buttons and a live preview. Long circular notes grow into rounded capsules so text stays on paper.

Focus and break durations are independently editable. Book-cover text and background colors preview in the same component used on the shelf. The overview shows completed workouts against an editable weekly target; body measurements remain in their dedicated view. Wishlist categories contain saved links and optional budgets; each wish opens its own relevant sample finds with explicitly fictional imagery. Other finds stay collapsed.

## Composition redesign — 12 November 2026

This pass preserves the established identity and workflows while replacing the accumulated stylesheet with one layout system. The reference comparison focuses on editorial grouping, the relationship between primary and supporting content, and content-sized surfaces.

The overview uses independent columns: agenda, inline reading rows and notes form the main stack; focus, rituals and weekly movement form a narrower tinted rail. Unrelated sections no longer stretch each other into empty grid rows. A shorter editorial masthead, ruled date strip and unframed intention line bring working content closer to the top. The compact timer places its ring beside its primary action.

The bookshelf separates current reading from the smaller saved/finished collection. The focus page pairs a horizontal timer/control composition with session history. Calendar, wellness and settings use open sections with restrained separators; wishlist entries form a compact index with an expanded photo-and-description row. On narrow screens these structures follow DOM reading order. The assistant launcher sits in the footer, with header access also available on mobile, so it cannot cover working controls. Full-page mobile conversations grow naturally around the composer.

The lead owns CSS; Herdr frontend owns structural JSX only. Independent visual criticism and responsive browser testing run in separate panes without changing source or saved data. Browser screenshots—not CSS values alone—drive iteration. See [composition evidence](COMPOSITION.md) for measured changes and captured results.
