# Replaceable graphical asset slots (CENTRAL-157)

Markup carries `data-asset-slot="..."`. To swap artwork, replace the file(s) below with an approved asset of the same
name, format (WebP) and aspect ratio, then record its licence in `CREDITS.md`. No markup or code change is needed.

| Slot | Files | Aspect | Used on |
|---|---|---|---|
| hero-earth | earth-globe-640/1100/1600.webp | 1:1, transparent-black background | Homepage hero |
| hero-poster | hero-poster.webp | 16:10 | Homepage film still (shown until the visitor presses Play) |
| showcase-horizon | earth-horizon-2400.webp | 8:3 | Homepage product showcase, auth pages, console header, AI card |
| product-desktop | product/command-centre-desktop.webp, product/finance-desktop.webp | 1440x900 | Laptop frame, tour thumbnails |
| product-tablet | product/command-centre-tablet.webp | 834x1112 | Tablet frame |
| product-phone | product/command-centre-phone.webp, product/finance-phone.webp | 390x612 | Phone frame, tour thumbnail |
| industry-<key> | industry/<key>-800/1400/2000/thumb.webp (transport, trades, cleaning, clinic, retail, professional, hospitality, construction) | 2:1 | Workspace hero (by detected industry), homepage industry cards |

Product screens must be captured from the synthetic demonstration only:
`node scripts/visual/capture.mjs <base> <access.json> <out> --only workspace --clean`.
