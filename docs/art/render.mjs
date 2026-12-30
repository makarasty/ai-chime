// Draws every picture of the project: node docs/art/render.mjs
// Needs ffmpeg and CHROMIUM_PATH (or AGENT_BROWSER_EXECUTABLE_PATH): a Chromium that still accepts --load-extension.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const art = dirname(fileURLToPath(import.meta.url));
const root = join(art, '../..');
const work = mkdtempSync(join(tmpdir(), 'ai-chime-art-'));
const only = process.argv.slice(2); // names of pictures, all by default
const wanted = (name) => !only.length || only.includes(name);

const proc = spawn(process.env.CHROMIUM_PATH ?? process.env.AGENT_BROWSER_EXECUTABLE_PATH, ['--headless=new', '--mute-audio', '--no-first-run', '--lang=en-US',
  '--remote-debugging-port=0', `--user-data-dir=${join(work, 'profile')}`, `--load-extension=${root}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const deadline = setTimeout(() => { console.error('timed out'); proc.kill(); process.exit(1); }, 400_000);
let log = '';
const ws = new WebSocket(await new Promise((resolve) => proc.stderr.on('data', (data) => {
  const found = /DevTools listening on (ws:\S+)/.exec(log += data);
  if (found) resolve(found[1]);
})));
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
const pending = new Map();
let id = 0;
ws.addEventListener('message', ({ data }) => {
  const { id: answered, error, result } = JSON.parse(data);
  if (!answered) return;
  const { resolve, reject } = pending.get(answered);
  pending.delete(answered);
  if (error) reject(new Error(error.message)); else resolve(result);
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  pending.set(++id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function open(url, before = '') {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const page = {
    send: (method, params) => send(method, params, sessionId),
    async eval(expression) {
      const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    size: (width, height, deviceScaleFactor) => page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false }),
    async shot(file) {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
    },
  };
  await page.send('Page.enable');
  await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  if (before) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  await page.send('Page.navigate', { url });
  await sleep(1000);
  return page;
}

function gif(name, fps, frames) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', join(frames, '%03d.png'), '-vf',
    'split[a][b];[a]palettegen=stats_mode=full:max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', join(root, 'docs', `${name}.gif`)]);
}
const frameDir = (name) => { const dir = join(work, name); mkdirSync(dir); return dir; };
const frameFile = (dir, i) => join(dir, `${String(i).padStart(3, '0')}.png`);

try {
  await sleep(4000); // a bundled ad blocker reloads every tab soon after a first start
  const scene = await open(pathToFileURL(join(art, 'scene.html')).href);
  await scene.eval('draw("social"); document.fonts.ready.then(() => 0)');

  if (wanted('icons')) {
    mkdirSync(join(root, 'icons'), { recursive: true });
    for (const size of [16, 32, 48, 128]) {
      await scene.size(size, size, 1);
      await scene.eval(`draw('icon', { size: ${size} })`);
      await scene.shot(join(root, 'icons', `${size}.png`));
    }
  }
  if (wanted('social')) {
    await scene.size(1280, 640, 1);
    await scene.eval('draw("social")');
    await scene.shot(join(root, 'docs/social.png'));
  }
  if (wanted('hero')) {
    const dir = frameDir('hero');
    const fps = 20;
    await scene.size(838, 400, 2);
    const count = await scene.eval(`LOOP * ${fps}`);
    for (let i = 0; i < count; i++) {
      await scene.eval(`draw('hero', { t: ${i / fps} })`);
      await scene.shot(frameFile(dir, i));
    }
    gif('hero', fps, dir);
  }

  if (wanted('popup')) {
    // The extension's own popup, with its clock in our hands so that every frame is exact.
    const { targetInfos } = await send('Target.getTargets');
    const extension = targetInfos.find(({ url }) => url.endsWith('/background.js')).url.replace('background.js', 'popup.html');
    const popup = await open(extension, `
      let now = 0; const queue = new Map(); let next = 0;
      performance.now = () => now;
      window.requestAnimationFrame = (f) => (queue.set(++next, f), next);
      window.cancelAnimationFrame = (n) => queue.delete(n);
      window.advance = (ms) => { now += ms; const all = [...queue.values()]; queue.clear(); all.forEach((f) => f(now)); };`);
    await popup.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await popup.size(340, 600, 2);
    const height = await popup.eval('Math.ceil(document.querySelector("main").getBoundingClientRect().height)');
    await popup.size(340, height, 2);
    await sleep(500);
    await popup.eval(`const hand = document.documentElement.appendChild(document.createElement('div'));
      hand.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;pointer-events:none;z-index:9';
      hand.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2v17l4.5-4 3 7 3.2-1.4-3-6.8H18z" fill="#14232b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'; 0`);
    const fps = 20;
    const dir = frameDir('popup');
    const clicks = ['marimba', 'harp', 'vibraphone', 'kalimba'];
    const each = 1.9 * fps;
    const point = (sound) => popup.eval(`(() => { const r = document.querySelector('[value="${sound}"]').getBoundingClientRect(); return [r.x + r.width * 0.72, r.y + r.height * 0.4]; })()`);
    let from = await point('kalimba');
    let frame = 0;
    for (const sound of clicks) {
      const to = await point(sound);
      for (let i = 0; i < each; i++) {
        const way = Math.min(1, i / 9);
        const [x, y] = from.map((v, axis) => v + (to[axis] - v) * way * way * (3 - 2 * way));
        await popup.eval(`hand.style.translate = '${x}px ${y}px'; ${i === 11 ? `document.querySelector('[value="${sound}"]').click();` : ''} advance(${1000 / fps}); 0`);
        await popup.shot(frameFile(dir, frame++));
      }
      from = to;
    }
    gif('popup', fps, dir);
  }
} finally {
  clearTimeout(deadline);
  const exited = new Promise((resolve) => proc.once('exit', resolve));
  send('Browser.close').catch(() => {});
  await exited;
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
