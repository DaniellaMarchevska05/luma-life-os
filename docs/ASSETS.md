# Asset credits

- [Emojibase](https://emojibase.dev/): MIT-licensed English Unicode 16 emoji data from `emojibase-data` 16.x, served locally on demand. This avoids newer Unicode 18 glyphs that showed missing-character boxes on the tested Mac. The [bundled license](../frontend/public/licenses/emojibase.txt) retains the copyright and permission notice. Emojis use device-native glyphs; available glyph shapes depend on the operating system. No third-party image or emoji CDN is used.

- `frontend/public/art/spotify-logo.svg`: unmodified black full Spotify logo from Spotify's [official brand asset archive](https://developer.spotify.com/images/guidelines/design/2024-spotify-full-logo.zip), used to attribute the Spotify integration under its [design guidelines](https://developer.spotify.com/documentation/design). Album artwork is displayed directly from Spotify's image CDN without cropping or overlays; it is not bundled with Luma. Browser-test artwork is a synthetic fixture.

- [Manrope / Fontsource](https://fontsource.org/fonts/manrope): SIL Open Font License 1.1. Self-hosted npm package `@fontsource/manrope`.
- [Cormorant Garamond / Fontsource](https://fontsource.org/fonts/cormorant-garamond): SIL Open Font License 1.1; copyright The Cormorant Project Authors. Self-hosted `@fontsource/cormorant-garamond`.
- [Great Vibes / Fontsource](https://fontsource.org/fonts/great-vibes): SIL Open Font License 1.1. Self-hosted `@fontsource/great-vibes`.
- [Phosphor Icons](https://github.com/phosphor-icons/react): MIT license. Installed as `@phosphor-icons/react`.
- `frontend/public/art/heart-ribbon.png`: original AI-generated satin ribbon, chrome heart, pearls and stars, created for this application using the built-in image-generation tool on 11 November 2026. Transparent original is preserved. No stock marketplace asset or copied reference photograph is used.
- `frontend/public/art/shopping-samples.png`: original AI-generated 3×2 product photo sheet, created on 11 November 2026. Cells depict a Christmas tree, Christmas pillow, ceramic mug, mushroom lamp, rose cardigan and brown crossbody bag. These are fictional sample illustrations, not seller photographs, brand provenance or live offers.
- Luma wordmark treatment, cover compositions, charts, ticket details and code-native decorations are original application compositions. Book covers are stylized local representations, not reproductions of publishers' cover art.
- Weather data: [Open-Meteo](https://open-meteo.com/), attributed in the weather UI. Check applicable service terms before changing deployment usage.
- Shopping examples are illustrative catalogue entries, not copied marketplace listings or verified offers. Links open searches; seller imagery and text are not scraped.

The 23 user-supplied JPEGs informed the visual direction; they remain outside the repository and are not distributed as application assets. See [design rationale](DESIGN.md) for specific references and their influence.
