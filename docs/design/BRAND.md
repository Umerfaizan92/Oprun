# Oprun AI brand library (MB-12)

One source: [`src/brand.js`](../../src/brand.js). Tests: `scripts/brand-library.test.mjs`.

| What | Value |
|---|---|
| Name | **Oprun AI** (short: Oprun) |
| Site / general email | https://oprun.ai · hello@oprun.ai (security, billing and system senders keep their own addresses) |
| Gold (actions, focus, brand) | `#E6B455` (dark theme token `--sp-gold`; light theme uses `#8A6408` for contrast on white) |
| Deep gold | `#A87829` (`--sp-gold-600`) |
| Midnight (background, browser bar, app splash) | `#070B14` (`--sp-midnight`) |
| Text on gold | `#17120A` (`--sp-on-gold`) |

Approved logo (CENTRAL-201, owner-approved 8 Dec 2026; supersedes the arrow-ring mark and the Eclipse, Meridian and
Corona concepts): the gold interlaced rings around an Earth globe, with OPRUN, RUN THE WORLD. and GLOBAL OPERATING SYSTEM.
The source is the approved film `saas/media/brand/oprun-globe-master.mp4` (SHA-256 b7529d54…a11e56, kept unchanged).
Every asset is cut from its frames by `scripts/build-approved-brand.mjs`; nothing is redrawn. Only the inner Earth moves;
rings, wording, lighting and background stay still, and no CSS may rotate, scale or bob the mark.

Assets (all in `saas/`, names unchanged so every page, email and loader keeps working): `oprun-icon.svg`,
`oprun-mark.svg`, `oprun-logo.svg` (the round mark at 96/144/256 px), `favicon.ico` (16/32/48), `oprun-icon-192.png` /
`oprun-icon-512.png` (installed app, Android, Apple touch icon, platform emails), `oprun-icon-34/68/102.webp` (header
logo at 1×/2×/3×), `media/brand/oprun-lockup-*.webp` (full lockup), `media/brand/oprun-globe-poster-*.webp` (static
poster) and `media/demos/oprun-brand.{mp4,webm}` (the brand film: silent, played once on request, never looped).
The iOS app icon (1024 px) is upscaled from a ~580 px mark in the 1536×864 master; a higher-resolution master would
improve it.

Rules
- Pages, the app manifest and emails take names, colours and icons from the library only; the test fails otherwise.
- Gold & black is the identity (D-056, brief 26 Nov 2026). Purple/cyan/navy proposals are not used.
- Platform emails draw the Oprun mark in HTML (shows with images blocked, T-189); business emails use the
  business's own name, colour and logo.
- Retired names (`superpro-icon*`, `superpro-mark.svg`) redirect permanently to the library; do not add new copies.
