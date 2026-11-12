# Composition review — 12 November 2026

The running application was captured and inspected against the supplied editorial, scrapbook, iridescent and perfume-ticket references. This pass retains the existing palette, typefaces, artwork and features.

## Measured changes

Measurements use the existing local dataset at a 1440 × 900 viewport after fonts and artwork load. Positions change with user content; these are observations, not fixed layout requirements.

| Region | Before | After |
| --- | ---: | ---: |
| Agenda starts | 534px | 393px |
| Compact focus height | 604px | 299px |
| Reading starts | 1162px | 719px |
| Empty area caused by shared agenda/focus row | 224px | Removed through independent stacks |

The overview is 1456px tall at both 1440px and 1280px widths with this dataset. At 390px, its main and supporting stacks follow reading order and the document width remains 390px. Existing board coordinates remain intact inside its scrollable viewport.

## Rendered evidence

- [Desktop overview](images/overview.png)
- [Mobile overview](images/mobile.png)
- [Bookshelf composition](images/books.png)
- [Focus and history](images/focus.png)
- [Expanded wishlist find](images/wishlist.png)

Local before/iteration captures and geometry reports are retained under ignored `artifacts/composition-before`, `artifacts/composition-pass1`, and `artifacts/composition-after`. Reference JPEGs are not redistributed.

## Iterations and acceptance

The first browser pass exposed intrinsic note-canvas sizing forcing the overview column wider than its grid. Constraining the internal grid track fixed that overflow. Subsequent screenshots exposed a mobile timer heading confined to one grid cell, undersized overview reading metadata, and the floating assistant overlapping inputs. These were corrected before final capture. Independent responsive testing then identified a clipped composer at 320px; the full-page mobile conversation now grows with its content.

The full 25-test browser suite passed. After the final launcher relocation, six assistant/navigation/responsive tests passed again. ESLint, TypeScript and the Vite build passed. The backend and data contracts were not changed by this pass.

Independent source/runtime review found no new high/medium functional issue: all existing event handlers were preserved, rendered notes matched their offscreen measurements at 320/390/768/1440px, and long capsule notes and draft-only book contrast correction remained functional. Existing user-selected dark cover colors remain unchanged; their editor provides the explicit correction control.

## Independent visual assessment

Herdr visual critic `w2:p7` captured and viewed overview, focus, bookshelf and wishlist at desktop 1440×900, laptop 1280×720 and mobile 390×844. Its conservative subjective overall score was **about 7.2/10**, with no blocking layout defect observed. Overview averages improved from 5.3 to 7.3 on desktop, 4.8 to 7.0 on laptop, and 4.9 to 6.8 on mobile. These are one reviewer's judgments, not objective test results or a claim of reference-level perfection.

The final laptop bookshelf check places all three cover tops at 380.4px and all reading-progress lines at or above 709.9px. Cover footer text retains 16px clearance. Timer secondary text is 11px, overview reading progress 12px, and the mobile header assistant target 44×44px.

Remaining intentional tradeoffs: mobile displays the main stack before the wellbeing rail, putting the overview timer farther down the page; Focus remains directly available in navigation. Existing user-chosen low-contrast book colors are preserved and can be corrected explicitly in the editor. These limitations are not hidden by the test results.

Responsive review verified the mobile chat repair at 320×720, 320×480 and 390×600: messages retain space, the composer and disclaimer remain within the content-sized panel, and page scrolling reaches the unobscured Send button. No message was sent during this read-only review.

The responsive tester `w2:p8` inspected all ten views at 320×720, 390×844, 768×1024, 1280×720, 1440×900 and 1920×1080: 60/60 had no document overflow or page errors. Seven editors at three viewport sizes produced 21/21 contained, scrollable, Escape-dismissible dialogs. The final chat-specific evidence supersedes earlier screenshots of its clipped state. One pre-existing keyboard issue remains outside this composition change: the nonmodal chat drawer does not move focus on opening or close with Escape; its Close button remains available. This is recorded rather than treated as a passed accessibility check.
