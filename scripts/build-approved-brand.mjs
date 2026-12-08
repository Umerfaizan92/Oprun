// CENTRAL-201: build every OPRUN brand asset from the owner-approved logo film (saas/media/brand/oprun-globe-master.mp4).
// Nothing is redrawn: each asset is cut from the approved frames. Static assets use the first frame; the brand film is the
// approved footage, silent, played once (only the inner Earth moves). File names stay the same so every page, email,
// loader and test that points at them keeps working. Run: node scripts/build-approved-brand.mjs
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ffmpeg = require('ffmpeg-static');
const sharp = require('sharp');

const MASTER = 'saas/media/brand/oprun-globe-master.mp4';
const MASTER_SHA256 = 'b7529d54b923f07d176481501d50454d9c950951bbfad3552c76940adfa11e56';
// Geometry measured on the 1536x864 master: rings centre and outer radius, globe centre and radius, full lockup box.
const RING = { cx: 769, cy: 321, r: 290 };
const GLOBE = { cx: 769.5, cy: 334.5, r: 118 };
const LOCKUP = { left: 425, top: 22, width: 686, height: 806 };
const PLATE = { r: 10, g: 8, b: 5 };

const sha = crypto.createHash('sha256').update(fs.readFileSync(MASTER)).digest('hex');
if (sha !== MASTER_SHA256) throw new Error('approved master changed: ' + sha);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oprun-brand-'));
const ff = (...a) => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
const frame = path.join(tmp, 'frame0.png');
ff('-i', MASTER, '-frames:v', '1', frame);
const { data: rgb, info } = await sharp(frame).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;

// Square crop of the rings (exact pixels), with a soft circular edge so the frame background does not show as a box.
const side = RING.r * 2, x0 = RING.cx - RING.r, y0 = RING.cy - RING.r;
function ringCrop(keyed) {
  const out = Buffer.alloc(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const sx = x0 + x, sy = y0 + y, o = (y * side + x) * 4;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
    const i = (sy * W + sx) * 3; let r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
    const d = Math.hypot(sx - RING.cx, sy - RING.cy), edge = Math.max(0, Math.min(1, (RING.r - d) / 6));
    let a = 1;
    if (keyed && Math.hypot(sx - GLOBE.cx, sy - GLOBE.cy) > GLOBE.r) {
      // Unpremultiply from the near-black background: exact on dark surfaces, background glow and dust drop out.
      const m = Math.max(r, g, b) / 255; a = m < 0.1 ? 0 : Math.min(1, (m - 0.1) / 0.9 * 1.15);
      if (a > 0) { r = Math.min(255, r / Math.max(a, m)); g = Math.min(255, g / Math.max(a, m)); b = Math.min(255, b / Math.max(a, m)); }
    }
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = Math.round(255 * a * edge);
  }
  return sharp(out, { raw: { width: side, height: side, channels: 4 } });
}
// The approved mark sits on its own dark background; small marks keep it as a round plate (exact pixels, soft edge).
const plated = await ringCrop(false).png().toBuffer();
const appIcon = async (size, markShare = 0.8) => {
  const m = Math.round(size * markShare), pad = Math.round((size - m) / 2);
  const mark = await sharp(plated).resize(m, m, { kernel: 'lanczos3' }).toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: { ...PLATE, alpha: 1 } } })
    .composite([{ input: mark, left: pad, top: pad }]).png({ compressionLevel: 9, palette: size <= 512, quality: 92, effort: 10 });
};
const write = async (file, img) => { await img.toFile(file); return file; };
const outputs = [];
// Installed app, Apple touch, Android and email icons (full-bleed plate; mark inside the maskable safe zone).
outputs.push(await write('saas/oprun-icon-512.png', await appIcon(512)));
outputs.push(await write('saas/oprun-icon-192.png', await appIcon(192)));
outputs.push(await write('mobile/ios/Oprun/Assets.xcassets/AppIcon.appiconset/AppIcon.png', (await appIcon(1024, 0.8)).flatten({ background: PLATE })));
// Small header logo (transparent mark) at 1x/2x/3x.
for (const s of [34, 68, 102]) outputs.push(await write(`saas/oprun-icon-${s}.webp`, sharp(plated).resize(s, s, { kernel: 'lanczos3' }).webp({ quality: 85, alphaQuality: 70, effort: 6 })));
// SVG names kept for every <img>/<link> that already points at them; each embeds the approved pixels.
const svg = async (px, label) => {
  const b64 = (await sharp(plated).resize(px, px, { kernel: 'lanczos3' }).webp({ quality: 80, alphaQuality: 60, effort: 6 }).toBuffer()).toString('base64');
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${px} ${px}" width="${px}" height="${px}" role="img" aria-label="${label}"><title>${label}</title><image width="${px}" height="${px}" href="data:image/webp;base64,${b64}" xlink:href="data:image/webp;base64,${b64}"/></svg>\n`;
};
fs.writeFileSync('saas/oprun-icon.svg', await svg(96, 'OPRUN')); outputs.push('saas/oprun-icon.svg');
fs.writeFileSync('saas/oprun-mark.svg', await svg(144, 'OPRUN')); outputs.push('saas/oprun-mark.svg');
fs.writeFileSync('saas/oprun-logo.svg', await svg(256, 'OPRUN')); outputs.push('saas/oprun-logo.svg');
// favicon.ico with PNG entries (16, 32, 48) from the plated icon.
const icoSizes = [16, 32, 48], pngs = [];
for (const s of icoSizes) pngs.push(await (await appIcon(s, 0.92)).toBuffer());
const head = Buffer.alloc(6 + 16 * pngs.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
let off = head.length;
pngs.forEach((p, i) => { const e = 6 + 16 * i; head[e] = icoSizes[i]; head[e + 1] = icoSizes[i]; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(p.length, e + 8); head.writeUInt32LE(off, e + 12); off += p.length; });
fs.writeFileSync('saas/favicon.ico', Buffer.concat([head, ...pngs])); outputs.push('saas/favicon.ico');
// Full lockup (mark, OPRUN, RUN THE WORLD., GLOBAL OPERATING SYSTEM) on its approved background, and the static poster.
fs.mkdirSync('saas/media/brand', { recursive: true });
for (const w of [686, 343]) outputs.push(await write(`saas/media/brand/oprun-lockup-${w}.webp`, sharp(frame).extract(LOCKUP).resize(w).webp({ quality: 86, effort: 6 })));
outputs.push(await write('saas/media/brand/oprun-lockup.png', sharp(frame).extract(LOCKUP).png({ compressionLevel: 9 })));
for (const w of [1536, 960]) outputs.push(await write(`saas/media/brand/oprun-globe-poster-${w}.webp`, sharp(frame).resize(w).webp({ quality: 82, effort: 6 })));
// Brand film: the approved footage, silent, 1280x720 delivery variants (master kept unchanged alongside).
ff('-i', MASTER, '-an', '-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-map_metadata', '-1', 'saas/media/demos/oprun-brand.mp4');
ff('-i', MASTER, '-an', '-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '33', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', '-map_metadata', '-1', 'saas/media/demos/oprun-brand.webm');
fs.writeFileSync('saas/media/demos/oprun-brand.vtt', 'WEBVTT\n\n00:00:00.000 --> 00:00:08.000\nOPRUN. Run the world. Global operating system.\n');
outputs.push('saas/media/demos/oprun-brand.mp4', 'saas/media/demos/oprun-brand.webm', 'saas/media/demos/oprun-brand.vtt');
fs.rmSync(tmp, { recursive: true, force: true });
for (const f of outputs) console.log(String(fs.statSync(f).size).padStart(9), f);
