# Integration and review log

Herdr roles: lead `w2:p1` owns repository, infrastructure, extension, integration tests, release, and `frontend/src/styles.css`; frontend `w2:p5` owns the remaining `frontend/` files; backend `w2:p6` owns `backend/`. Changes use one shared feature branch and disjoint file ownership. Stylesheet ownership was explicitly transferred to the lead before editing. Review feedback is sent through Herdr CLI with explicit file ownership retained.

## Lead review findings and resolutions

- Initial assistant scope was task-only. Requested typed cross-application plans and evaluations for events, notes, habits, books and the remaining lifecycle collections.
- Initial realtime bridge was conversational only. Requested an `app_command` tool through the same validated workflow, mandatory approval for voice mutations, and a custom response event rendered by the frontend. No voice approval tool is exposed.
- Initial shopping suggestions merely echoed wishlist budgets. Requested a labelled sample secondhand catalogue with daily ranking, relevant searches and no claim of live prices or availability.
- Semantic seed colors were being passed to native CSS/color inputs. Requested a palette mapping in the frontend and valid hex for imported event colors.
- Requested safe limited inline note formatting without raw HTML, keyboard positioning, and retry-safe persistence.
- Dependency audit found a moderate minimatch advisory in frontend developer tooling. Requested a compatible patched dependency plus lint/build verification rather than an unreviewed forced downgrade.
- Source secret scan initially found no secrets. Final tracked-content and Git history scans are recorded with the release verification.

Final evidence and limitations are recorded in [verification](VERIFICATION.md). Do not interpret this work log as a claim that unrun checks passed.

## Reference-led redesign review

After locating and inspecting the 23 actual visual references, the frontend owner reworked the welcome composition and font imports; the lead replaced the visual system and created the original satin/chrome artwork. The backend owner independently checked reference fidelity, readable contrast, mobile metrics, navigation and decorative layers.

Larger editorial note headings exposed underestimated note heights. Frontend replaced character-count estimates with shared safe markup measured after font loading, actual rotated geometry, observed canvas sizing, and final-payload placement. Review then found and fixed an auth-generation race across measurement awaits. The final browser suite passed all 17 tests, including long formatted notes contained within the canvas without creation collisions.

## Layout and workflow refinement review

Lead took explicit ownership of Board, NotePaper, rendered geometry and Focus while frontend owned App/Editor/BookCover/WishlistView and backend owned data/provider changes. Herdr review found and corrected stale auth-generation updates, colliding wishlist cache keys, cross-tab idle timer identities, fit-all height handling, an oversized intrinsic dashboard grid, ellipse text escaping, unreadable custom cover combinations and unsupported photo provenance. Default note width is 180px; all notes are rendered, with shared canvas access rather than a hidden three-note subset.

Backend defaults hydrate legacy records without rewriting JSON. Six generated product illustrations map only to their exact fictional subjects; unpictured catalogue variants were removed. Unknown product families yield an explicit empty result. The photograph sheet, API identity and expanded wish label are covered by tests. External links open searches, never fabricated live listings.
