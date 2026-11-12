# Luma — a personal editorial workspace

## Current direction

The user preferred the first pink Luma design over the later research-led redesign. The app now restores that identity while retaining subsequent functionality. Current work corrects margins, stacked gaps, control placement and shelf proportions within that direction. It does not treat a technically passing screenshot audit as user approval. See [current composition](COMPOSITION.md) and [verification](VERIFICATION.md).

The research and implementation notes below describe a superseded direction; they remain useful historical rationale, not an account of the current CSS.

## Earlier direction — superseded

The day is the lead story. Focus is its working companion; books are a tactile collection; rituals and movement are supporting records. The interface should feel intimate, orderly and useful. Expressive branding belongs in the titleplate, while task text and controls remain quiet and readable.

This direction follows the user's request for research before implementation. A dedicated agent studied all 23 supplied JPEGs, primary design-system guidance and actual award-winning sites. A separate agent audited the baseline and independently reviewed the implementation. The user rejected the preceding composition and card-restoration passes; their successful geometry checks did not establish visual quality or acceptance.

## What the references teach

- **it girl:** a strong masthead and lead subject establish priority; supporting columns use a different density. Applied as a joined title/heart above an agenda-led workspace.
- **Perfume tickets:** image, copy and stub form one meaningful object. Applied as grouped timer controls and a shared ritual/movement region, rather than one identical card per statistic.
- **2027:** repeated objects earn a regular grid with consistent baselines. Applied to dates, check-ins and book collections.
- **The claw club:** branding gives way quickly to useful content; distinct content types receive distinct spatial budgets.
- **JIII Atelier, Raasiel and the romantic heart references:** one rich material subject works against quieter text. Luma retains its existing heart, serif/script pairing and warm paper without spreading ornament over every control.

The research also inspected current live versions of Truekind and Siena Film Foundation after verifying their [CSS Design Awards](https://www.cssdesignawards.com/sites/truekind-skincare/47538) and [Awwwards](https://www.awwwards.com/sites/siena-film-foundation) records. Their grouping, value contrast and typographic relationships transfer; promotional loading screens and full-viewport marketing sections do not suit a daily-use application. An award record does not imply the live site remains identical to the awarded version.

Reference images remain local in `Downloads/daniinspoos`; third-party photographs and artwork are not redistributed. The complete study, source links, contact sheets and actual website captures are under ignored `artifacts/design-research`.

## Principles and implementation

**Hierarchy and proximity.** Scale, contrast and grouping communicate relative importance. The masthead no longer competes with a subtitle, a statistics strip and a second motivational banner. One context/action toolbar precedes the actual workspace. This applies [NN/g's visual hierarchy guidance](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/) to Luma's content.

**Grid and space.** Shared outer edges and a 4/8/12/16/24/32 spacing vocabulary establish relationships. The overview uses unequal primary/supporting columns, a wider reading region and grouped care, then a full-width note canvas. Card heights follow their contents. Mobile DOM order is plan, Focus, reading, rituals/movement, notes. These are application-specific decisions informed by Carbon's [grid](https://www.carbondesignsystem.com/building-blocks/foundations/2x-grid/overview) and [spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview) guidance, not a claim that every gap must be equal.

**Type roles.** Cormorant Garamond and Great Vibes retain the expressive titleplate; Manrope carries useful information. Desktop display type is 40–44px, section headings 22–24px, primary interface text 14px and most metadata 12px. Decorative cover text has its own bounded scale. The distinction follows Carbon's [productive and expressive typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/overview). Chart labels now remain native-size HTML text instead of shrinking with an SVG viewBox.

**Color roles.** Warm paper `#fffdfc`, plum ink `#32272f`, muted ink `#756770`, dusty rose `#8d4767`, blush `#f6edf1` and fine rules `#e4dce0` provide a quiet field, readable content and selective emphasis. Saved book and note colors remain user data. Surface and accent roles are informed by [Android's color guidance](https://developer.android.com/design/ui/mobile/guides/styles/color).

**Content-specific proportions.** The compact timer places controls beside its ring. Books use bounded covers, adjacent metadata in the overview, and a primary shelf beside smaller saved/finished sections. The detailed shelf uses auto-fit to avoid reserving an empty column. Rituals remain a checklist; movement remains a compact count/progress group. Dedicated Focus and Board pages no longer repeat their own headings and actions inside the working surface.

## Protected behavior and review

Navigation, forms, all App event handlers, API contracts, saved colors, note geometry, focus recovery and assistant approval behavior are preserved. The assistant launcher remains in footer flow; mobile header access remains available. Existing editor scrolling, visible focus and reduced-motion rules remain shared in `styles.css`. `composition.css` owns the current visual system and responsive layout.

Unslop, web-design-engineer, Vercel interface guidelines and React guidance informed the work. Generic skill bans on script or requirements for marketing motion do not override the user's established identity or product needs. Browser screenshots and independent criticism assess composition separately from automated checks. See [the composition evidence](COMPOSITION.md) and [verification](VERIFICATION.md) for outcomes and limits.
