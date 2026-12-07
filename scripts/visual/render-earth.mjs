// CENTRAL-154: renders the cinematic Earth artwork from NASA's public-domain "The Earth at night" map
// (Wikimedia Commons File:The_earth_at_night.jpg, 13500x6750, public domain, sha256 43b8c6cb...01f2).
// Orthographic projection, champagne-gold city lights, atmospheric rim and a sunrise on the limb; transparent
// background so the same files compose on obsidian (Dark) and ivory (Light) surfaces.
//   node scripts/visual/render-earth.mjs <earth-at-night.jpg> [out-dir=saas/media]
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const [src, outDir = 'saas/media'] = process.argv.slice(2);
if (!src) { console.error('usage: render-earth.mjs <earth-at-night.jpg> [out-dir]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const MW = 4096, MH = 2048;
const map = await sharp(src, { limitInputPixels: false }).resize(MW, MH).removeAlpha().raw().toBuffer();
const rad = Math.PI / 180, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };

function sample(lat, lon) {
  let u = ((lon + 180) / 360) % 1; if (u < 0) u += 1;
  const fx = u * (MW - 1), fy = clamp((90 - lat) / 180) * (MH - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = (x0 + 1) % MW, y1 = Math.min(MH - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
  const px = (x, y, c) => map[(y * MW + x) * 3 + c];
  return [0, 1, 2].map((c) => (px(x0, y0, c) * (1 - tx) + px(x1, y0, c) * tx) * (1 - ty) + (px(x0, y1, c) * (1 - tx) + px(x1, y1, c) * tx) * ty);
}

// width/height of the image, disc centre (cx, cy) and radius r in pixels, view centre lat0/lon0, sun direction in
// view space (x right, y down, z towards the viewer).
function render({ width, height, cx, cy, r, lat0, lon0, sun, flare = 1, haloPx = 26, glowPx = 260, corePx = 16, streakPx = 6 }) {
  const out = Buffer.alloc(width * height * 4);
  const sinP = Math.sin(lat0 * rad), cosP = Math.cos(lat0 * rad), s = norm(sun);
  // Sunrise point: where the sun direction meets the limb (projected onto the image plane).
  const sl = Math.hypot(s[0], s[1]) || 1, fxp = cx + (s[0] / sl) * r, fyp = cy + (s[1] / sl) * r;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const nx = (x + 0.5 - cx) / r, ny = (y + 0.5 - cy) / r, rho = Math.hypot(nx, ny), i = (y * width + x) * 4;
    let R = 0, G = 0, B = 0, A = 0;
    const fpx = Math.hypot(x - fxp, y - fyp); // distance to the sunrise point, in pixels
    if (rho <= 1) {
      const nz = Math.sqrt(1 - rho * rho), c = Math.asin(rho), up = -ny;
      const lat = rho ? Math.asin(Math.cos(c) * sinP + (up * Math.sin(c) * cosP) / rho) / rad : lat0;
      const lon = lon0 + Math.atan2(nx * Math.sin(c), rho * Math.cos(c) * cosP - up * Math.sin(c) * sinP) / rad;
      const [mr, mg, mb] = sample(lat, lon);
      const lum = (0.3 * mr + 0.55 * mg + 0.15 * mb) / 255;
      const ice = lat < -60 ? clamp((lat + 66) / 6) : 1;                               // map's grey Antarctic ice
      const lights = Math.pow(clamp((lum - 0.08) / 0.92), 1.15) * 1.55 * ice;         // city lights
      const day = clamp(nx * s[0] + ny * s[1] + nz * s[2]);                              // lit hemisphere
      const twilight = clamp(1 - Math.abs(nx * s[0] + ny * s[1] + nz * s[2]) * 4.5) * Math.pow(1 - nz, 1.5); // terminator, near the limb
      const rim = Math.pow(1 - nz, 3.2);
      // Deep ocean base, gold city lights, cool rim, warm twilight band.
      const lit = Math.pow(day, 10) * Math.pow(1 - nz, 0.8);
      R = 5 + 255 * lights * 1.0 + 70 * rim + 150 * twilight + 230 * lit * 0.6;
      G = 9 + 255 * lights * 0.74 + 110 * rim + 95 * twilight + 170 * lit * 0.6;
      B = 20 + 255 * lights * 0.38 + 170 * rim + 40 * twilight + 110 * lit * 0.6;
      A = 255;
      const edge = clamp((1 - rho) * r / 1.5); A *= edge;                                // anti-aliased limb
    }
    // Atmosphere halo (outside and across the limb), warmer and stronger near the sunrise.
    if (rho > 1 - 3 * haloPx / r) {
      const d = Math.max(0, rho - 1) * r, near = Math.exp(-((fpx / glowPx) ** 2));
      const halo = Math.exp(-d / haloPx) * (0.55 + 1.2 * near) * (rho > 1 ? 1 : clamp((rho - (1 - 3 * haloPx / r)) / (3 * haloPx / r)));
      const hr = 120 + 135 * near, hg = 150 + 70 * near, hb = 255 - 120 * near;
      const ha = clamp(halo) * 255;
      const ta = A + ha * (1 - A / 255);
      if (ta > 0) { R = (R * A + hr * ha * (1 - A / 255)) / ta; G = (G * A + hg * ha * (1 - A / 255)) / ta; B = (B * A + hb * ha * (1 - A / 255)) / ta; }
      A = ta;
    }
    // Sunrise flare: bright core and a soft horizontal streak.
    if (flare) {
      const core = Math.exp(-((fpx / corePx) ** 2)) * 1.4 + Math.exp(-((fpx / (corePx * 5)) ** 2)) * 0.5;
      const streak = Math.exp(-(((y - fyp) / streakPx) ** 2)) * Math.exp(-Math.abs(x - fxp) / (glowPx * 1.4)) * 0.6;
      const f = clamp((core + streak) * flare);
      if (f > 0.002) { const fa = f * 255, ta = fa + A * (1 - f);
        R = (255 * fa + R * A * (1 - f)) / ta; G = (226 * fa + G * A * (1 - f)) / ta; B = (170 * fa + B * A * (1 - f)) / ta; A = ta; }
    }
    out[i] = clamp(R, 0, 255); out[i + 1] = clamp(G, 0, 255); out[i + 2] = clamp(B, 0, 255); out[i + 3] = clamp(A, 0, 255);
  }
  return sharp(out, { raw: { width, height, channels: 4 } });
}

const written = [];
async function save(img, name, widths, height0, width0) {
  const full = await img.png().toBuffer();
  for (const w of widths) {
    const file = path.join(outDir, `${name}-${w}.webp`);
    await sharp(full).resize(w, Math.round((height0 * w) / width0)).webp({ quality: 78, alphaQuality: 80, effort: 6 }).toFile(file);
    written.push([file, fs.statSync(file).size]);
  }
}
// 1. Globe: Australia and Asia at night, sunrise on the upper-right limb.
{ const W = 1600; await save(render({ width: W, height: W, cx: W / 2, cy: W / 2, r: W * 0.43, lat0: -12, lon0: 122, sun: [0.82, -0.42, -0.36] }), 'earth-globe', [640, 1100, 1600], W, W); }
// 2. Horizon: the planet's curved limb across the lower part of a wide banner, sunrise at the horizon.
{ const W = 2400, H = 900; await save(render({ width: W, height: H, cx: W * 0.5, cy: H + W * 0.86, r: W * 1.18, lat0: -62, lon0: 128, sun: [0.1, -0.72, -0.68], flare: 1.1, haloPx: 34, glowPx: 420, corePx: 22, streakPx: 7 }), 'earth-horizon', [900, 1600, 2400], H, W); }
for (const [f, b] of written) console.log(`${f} ${(b / 1024).toFixed(0)} KiB`);
