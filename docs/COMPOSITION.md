# Current composition — first pink direction refined

The welcome panel now uses a centered, bounded inner composition on desktop: the headline and heart sit closer together, and the date/statistics strip shares the same edges. Typography, artwork and the 244px panel height are preserved. Nine browser widths from 320 to 1920px were captured without document overflow; narrower layouts remain unchanged. Independent screenshot review supported the grouping and prompted alignment of the trailing stars. Evidence: `artifacts/hero-spacing/`; [current welcome crop](images/welcome.png).

The running app now uses the first pink visual direction with later functionality retained. Refinements target MacBook-sized browser space: remove the unused 59px header band, reduce doubled section gaps, size shelves deliberately, and let Focus history follow its contents. The earlier redesign below was superseded and is retained only as historical evidence.

At 1440×800 the dashboard Start focus control is at y743.5–783.5; at 1280×720 it still needs scrolling. Dedicated Focus controls finish around y698. Book covers are 190×263.9 rather than growing with the shelf; collapsed wishlist rows are approximately 174.5px. User-selected cover colors remain unchanged.

Fresh browser captures cover six views at 1440×800, 1280×720 and 390×844 in `artifacts/production-readiness/design/final/`; current authenticated build captures are `artifacts/production-readiness/running-{dashboard,focus,books}.png`. Independent review found no blocking regression within its reviewed scope. See [verification and limitations](VERIFICATION.md).

## Historical research-led composition — superseded

The preceding redesign and card restoration were not accepted by the user. This pass began with a dedicated research agent and an independent baseline critic before UI edits. Research covered all 23 supplied references, primary hierarchy/grid/type/color guidance, frontend design skills, and actual live sites with verified design awards. The resulting direction is documented in [DESIGN.md](DESIGN.md).

## Fundamental problems addressed

The previous interface introduced itself through several consecutive bands before useful work appeared. Similar card sizes assigned equal weight to unequal information, decorative headings competed with small task text, and the title/heart/weather lacked a clear grouping. Metrics also mixed scopes without stating them. Mobile chart labels technically fit but became approximately 5px tall when the SVG shrank.

The current implementation joins the title and heart, consolidates context and assistant access into one toolbar, explicitly labels all-date open tasks, moves reading totals into the reading region, and gives plan, timer, books, care and notes different layouts. Rituals and movement share one supporting region. Dedicated Focus and Board headings are no longer repeated. The chart separates native-size labels from its responsive plot. These are structural and information-hierarchy changes as well as stylesheet changes; no feature or backend behavior was added.

## Measured baseline and final result

These observations use the same local dataset after fonts load. Content and dates change heights naturally; values are not fixed layout requirements.

| Observation                  |       Baseline |       Final |
| ---------------------------- | -------------: | ----------: |
| Desktop 1440px plan top      |          492px |       334px |
| Laptop 1280px plan top       |          428px |       306px |
| Mobile 390px plan top        |          558px |       385px |
| Desktop compact Focus height |          372px |       308px |
| Desktop reading top          |          884px |       712px |
| Mobile Focus top             |          906px |       746px |
| Mobile chart axis text       | ~5px effective | 12px native |

The desktop plan is the dominant working region. Mobile retains plan then Focus in DOM and visual order. The overview does not claim that all tasks or sections fit one screen. More populated days were checked using browser-only response overrides, without changing stored data.

## Iteration and independent criticism

The first implementation exposed an unused fourth shelf column caused by auto-fill; auto-fit now distributes the actual collection. Agenda and care spacing were then reduced where separators and inherited margins added unnecessary volume. Book covers remain bounded instead of growing to fill the shelf. Native chart labels fixed a real readability defect that document-width checks missed.

The independent reviewer captured all ten views at four sizes during the audit, viewed all desktop types and representative mobile screens, and captured/viewed six fresh overview/books combinations after refinement. Their assessment is a substantially more coherent personal editorial workspace with no blocking regression in the reviewed scope. This is neither user acceptance nor a claim of award-level finish.

Independent AST comparison confirms all 60 App event attributes are identical as a multiset; state/handler statements and non-chart functions are unchanged. Focus and Board pre-render logic is unchanged. The new chart preserves data ordering, ranges and point positions while using percentage x coordinates and native pixel heights.

## Verification and evidence

- Final matrix: ten views at 320×720, 390×844, 768×1024, 1280×720, 1440×900 and 1920×1080; no document overflow or page errors. Board/table internal scrolling is intentional.
- Seven editors at three sizes, including 320×480; full-page and floating chat at four sizes. Short screens retain scrolling and reachable actions/composer. No messages or edits were submitted in the live-data audit.
- Empty, dense, loading and error states checked at 320/1440 using response interception. No mutation requests or page errors.
- All 25 existing Playwright tests passed against separate ports and a separate SQLite test database. Live workspace data was not used for test cleanup. ESLint and TypeScript/Vite build passed.
- Actual screenshot viewing covered all desktop view types, critical mobile layouts, short chat, editors and synthetic-content states. Geometry alone is not used as a visual-quality verdict.

Local evidence: `artifacts/art-direction/baseline`, `pass1`, `pass2`, `final`, and `states`; the final 60-view geometry is `artifacts/art-direction/final/geometry.json`. Research is `artifacts/design-research/research.txt`; the independent assessment is `artifacts/design-review/final-review.txt`. Artifacts are ignored by Git. Current preview images are in `docs/images`.

## Limits and intentional choices

Intrinsic content leaves about 46px below desktop Focus and 82px below reading before the next shared grid row. Stretching the cards would replace that exterior space with empty interiors. The independent reviewer accepted the asymmetry. At 1280×720, the longest current-book title puts its progress line just below the fold; normal scrolling exposes it without clipping.

A saved dark-green book cover retains its user-selected low-contrast text; readable external metadata and the existing explicit editor correction remain. No saved color was silently changed. The existing nonmodal chat drawer still does not transfer focus on opening or close with Escape; its Close button remains available. This pass is not comprehensive accessibility certification. Real microphone/provider integrations were not exercised.

Earlier evidence remains under `artifacts/restoration` and the older composition artifact directories. Their visual scores and acceptance language do not describe this implementation.
