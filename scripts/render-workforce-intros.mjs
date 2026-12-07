import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { workforceCandidates } from '../src/agents/workforce-candidates.js';

const destination = process.argv[2];
if (!destination) throw new Error('Supply a directory for the rendered clips');
await mkdir(destination, { recursive: true });
const browser = await chromium.launch();
const vtt = seconds => '00:00:' + String(seconds).padStart(2, '0') + '.000';

async function render(agent) {
  const portrait = await readFile(new URL('../src/agents/media/portraits/' + agent.id + '.webp', import.meta.url));
  const beats = [
    [5, agent.name + ' · Fictional OPRUN AI character'],
    [7, agent.specialty + '. ' + agent.introduction],
    [7, agent.tasks],
    [7, agent.escalation],
    [8, 'Intended schedule: ' + agent.intendedSchedule + '. ' + agent.availability + ' Workspace drafts require human review.'],
  ];
  let seconds = 0;
  const captions = beats.map(([duration, words]) => {
    const cue = vtt(seconds) + ' --> ';
    seconds += duration;
    return cue + vtt(seconds) + '\n' + words;
  });
  const page = await browser.newPage();
  try {
    const base64 = await page.evaluate(async ({agent, image, beats}) => {
      const portrait = new Image();
      portrait.src = image;
      await portrait.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 540;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(24);
      const recorder = new MediaRecorder(stream, {mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:850000});
      const chunks = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      const stopped = new Promise(resolve => { recorder.onstop = resolve; });
      const total = beats.reduce((sum, [duration]) => sum + duration, 0);
      function lines(text, x, y, width, lineHeight) {
        let line = '';
        for (const word of text.split(' ')) {
          const candidate = line ? line + ' ' + word : word;
          if (ctx.measureText(candidate).width > width && line) {
            ctx.fillText(line, x, y);
            y += lineHeight;
            line = word;
          } else {
            line = candidate;
          }
        }
        ctx.fillText(line, x, y);
      }
      function draw(time) {
        let offset = 0;
        const index = beats.findIndex(([duration]) => {
          if (time < offset + duration) return true;
          offset += duration;
          return false;
        });
        const glow = ctx.createRadialGradient(720, 390, 15, 720, 390, 510);
        glow.addColorStop(0, '#302617');
        glow.addColorStop(1, '#0b1019');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 960, 540);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#785e37';
        ctx.beginPath();
        ctx.ellipse(727, 284, 202, 133, -0.34, 0, Math.PI * 2);
        ctx.stroke();
        const orbit = time * 0.8;
        ctx.fillStyle = '#ffdc96';
        ctx.shadowColor = '#f3ba60';
        ctx.shadowBlur = 20;
        ctx.beginPath();
        const x = 202 * Math.cos(orbit);
        const y = 133 * Math.sin(orbit);
        ctx.arc(727 + x * Math.cos(-0.34) - y * Math.sin(-0.34),
          284 + x * Math.sin(-0.34) + y * Math.cos(-0.34), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.save();
        ctx.beginPath();
        ctx.arc(727, 280, 133, 0, Math.PI * 2);
        ctx.clip();
        const size = 266 + 12 * Math.sin(time / total * Math.PI);
        ctx.drawImage(portrait, 727 - size / 2, 280 - size / 2, size, size);
        ctx.restore();
        ctx.fillStyle = '#ffdc96';
        ctx.font = '600 22px sans-serif';
        ctx.fillText('OPRUN  /  AI WORKFORCE', 52, 79);
        ctx.font = '22px sans-serif';
        ctx.fillText(agent.department + ' · Fictional AI character', 52, 205);
        ctx.fillStyle = '#fff5e1';
        ctx.font = '52px Georgia, serif';
        ctx.fillText(agent.name, 52, 166);
        ctx.globalAlpha = Math.max(0.05, Math.min(1, (time - offset) * 4));
        ctx.font = '24px sans-serif';
        lines(beats[Math.max(0, index)][1], 52, 276, 485, 34);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#d9aa56';
        ctx.fillRect(52, 479, 856 * time / total, 2);
      }
      draw(0);
      recorder.start();
      const started = performance.now();
      await new Promise(resolve => {
        function frame() {
          const seconds = (performance.now() - started) / 1000;
          if (seconds >= total) return resolve();
          draw(seconds);
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
      recorder.stop();
      await stopped;
      stream.getTracks().forEach(track => track.stop());
      return await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(new Blob(chunks, {type:'video/webm'}));
      });
    }, {agent, image:'data:image/webp;base64,' + portrait.toString('base64'), beats});
    await writeFile(destination + '/' + agent.id + '.webm', Buffer.from(base64, 'base64'), {flag:'wx'});
    await writeFile(destination + '/' + agent.id + '.vtt', 'WEBVTT\n\n' + captions.join('\n\n') + '\n', {flag:'wx'});
    console.log(agent.id);
  } finally {
    await page.close();
  }
}
try {
  for (let index = 0; index < workforceCandidates.length; index += 4) {
    await Promise.all(workforceCandidates.slice(index, index + 4).map(render));
  }
} finally {
  await browser.close();
}
