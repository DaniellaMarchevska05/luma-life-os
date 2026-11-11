# Luma design read

A daily personal workspace, made for one person's changing rhythm. The first view answers: what needs my attention, what am I making time for, and what would make today feel good?

No visual reference images were present in the provided directory at kickoff. Its only file was `AGENTS.MD/AGENTS.md`. This is an original direction rather than a claimed reproduction of missing references.

## Direction

Warm humanist editorial, with a tactile learning board. Quiet ivory and ink hold the interface together. Butter yellow identifies primary actions; muted sage, apricot, and lavender distinguish personal collections. Whitespace and varied proportions give the dashboard rhythm without treating every activity as a KPI. Manrope is self-hosted through its licensed npm package; Phosphor icons supply one coherent icon family.

Design calibration: visual variance 6/10, motion 3/10, information density 6/10, asset dependence 2/10, original brand fidelity 8/10. The dashboard should be readable on a laptop and useful on a phone. Meaningful illustrations can be vector/code-native; no external photography is required to make this private workspace feel personal.

Typography follows a restrained type scale. Headings use tight tracking; body copy has comfortable line height. Labels are sentence case. Buttons have press, hover, focus, disabled, and loading feedback. Empty states suggest a next action and errors explain whether a write actually succeeded.

The learning board uses individually colored paper notes, free positioning, and a persistent layout. Pointer capture preserves the grab point. Editing stays separate from dragging. Keyboard alternatives and mobile layouts preserve access without requiring precise gestures. Formatting is rendered as text/limited markup, never unsanitized HTML.

Motion is feedback and spatial orientation, under 300 ms for routine UI, with reduced-motion and fine-pointer variants. Frequent navigation and keyboard commands are immediate. The focus timer uses an absolute deadline, not a counter that drifts when a tab sleeps.

## Skills applied

- **web-design-engineer**: design read, hierarchy, system tokens, browser acceptance, responsive states.
- **design-first-ui-prompting**: the shared UI brief and constraints passed to the frontend owner.
- **landing-page-design**: typography/spacing/interaction rigor, adapted to a private application rather than inserting marketing sections.
- **landing-page**: concrete action labels and content hierarchy; sales-page structure is outside this app's scope.
- **apple-design**: direct manipulation, immediate feedback, gesture continuity, accessible text sizing.
- **emil-design-eng** and **animate**: deliberate motion, press feedback, interruptibility and reduced-motion behavior.
- **imagegen** and **gpt-image-2** were consulted for asset strategy. The application uses code-native/vector artwork and licensed fonts/icons, so raster generation is unnecessary.
- **beautiful-article**, **motion-showreel**, and **web-video-presentation** were consulted for applicability. They explicitly target articles or video deliverables rather than an application, so their output workflows are not run.
- **Sites** was consulted. The requested Python/PostgreSQL/GitHub delivery is implemented as a repository and Docker stack; it does not fit the Sites Worker runtime. No disconnected static copy is published as though it were the full application.

The user's explicit autonomous-build instruction supersedes optional design confirmation checkpoints. All three Herdr panes share this direction and the API contract, with disjoint file ownership.
