// Draws every picture of the project: npm run pictures, or only some of them: node docs/art/render.ts icons hero
// Needs ffmpeg and what the tests need, CHROMIUM_PATH.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, newProfile, removeProfile, sleep, type Tab } from '../../test/browser.ts';

const FPS = 20;
const root = join(import.meta.dirname, '../..');
const only = process.argv.slice(2);
const wanted = (name: string): boolean => only.length === 0 || only.includes(name);

const profile = newProfile();
const browser = await launch({ profile, args: ['--lang=en-US'] });

const size = (tab: Tab, width: number, height: number, deviceScaleFactor: number): Promise<unknown> =>
  tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
const seeThrough = (tab: Tab): Promise<unknown> =>
  tab.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
async function shot(tab: Tab, file: string): Promise<void> {
  const { data } = await tab.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
  writeFileSync(file, Buffer.from(data, 'base64'));
}

/** A film: frames are added one by one, then become docs/<name>.gif. */
function film(name: string): { add: (tab: Tab) => Promise<void>; finish: () => void } {
  const dir = join(profile, name);
  mkdirSync(dir);
  let count = 0;
  return {
    async add(tab) {
      await shot(tab, join(dir, `${String(count).padStart(3, '0')}.png`));
      count += 1;
    },
    finish() {
      const palette =
        'split[a][b];[a]palettegen=stats_mode=full:max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle';
      const frames = ['-framerate', String(FPS), '-i', join(dir, '%03d.png')];
      execFileSync('ffmpeg', ['-v', 'error', '-y', ...frames, '-vf', palette, join(root, 'docs', `${name}.gif`)]);
    },
  };
}

async function drawScenes(): Promise<void> {
  const scene = await browser.open(pathToFileURL(join(import.meta.dirname, 'scene.html')).href, seeThrough);
  await scene.eval('draw("social"); document.fonts.ready.then(() => 0)');
  if (wanted('icons')) {
    for (const px of [16, 32, 48, 128]) {
      await size(scene, px, px, 1);
      await scene.eval(`draw('icon', { size: ${px} })`);
      await shot(scene, join(root, 'public/icons', `${px}.png`));
    }
  }
  if (wanted('social')) {
    await size(scene, 1280, 640, 1);
    await scene.eval('draw("social")');
    await shot(scene, join(root, 'docs/social.png'));
  }
  if (wanted('hero')) {
    const hero = film('hero');
    await size(scene, 838, 400, 2);
    const count = await scene.eval<number>(`LOOP * ${FPS}`);
    for (let i = 0; i < count; i++) {
      await scene.eval(`draw('hero', { t: ${i / FPS} })`);
      await hero.add(scene);
    }
    hero.finish();
  }
}

// The extension's own settings page, with its clock in our hands so that every frame is exact.
const OWN_CLOCK = `
  let now = 0, next = 0;
  const queue = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (queue.set(++next, f), next);
  window.cancelAnimationFrame = (n) => queue.delete(n);
  window.advance = (ms) => { now += ms; const all = [...queue.values()]; queue.clear(); for (const f of all) f(now); };`;
const HAND = `{
  const hand = document.documentElement.appendChild(document.createElement('div'));
  hand.id = 'hand';
  hand.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;pointer-events:none;z-index:9';
  hand.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2v17l4.5-4 3 7 3.2-1.4-3-6.8H18z" fill="#14232b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
} 0`;

async function openPopup(): Promise<Tab> {
  const popup = await browser.open(`chrome-extension://${browser.id}/popup/index.html`, async (tab) => {
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: OWN_CLOCK });
    await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await size(tab, 340, 600, 2);
  });
  await sleep(500);
  await size(popup, 340, await popup.eval<number>('Math.ceil(document.querySelector("main").offsetHeight)'), 2);
  return popup;
}

/** The pictures of the Chrome Web Store page, with the real settings in them. */
async function drawStore(): Promise<void> {
  const popup = await openPopup();
  const looks: string[] = [];
  for (const value of ['light', 'dark']) {
    await popup.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
    await sleep(300);
    const { data } = await popup.send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    looks.push(`data:image/png;base64,${data}`);
  }
  const scene = await browser.open(pathToFileURL(join(import.meta.dirname, 'scene.html')).href);
  const dir = join(root, 'docs/store');
  mkdirSync(dir, { recursive: true });
  await scene.eval('draw("social"); document.fonts.ready.then(() => 0)');
  await size(scene, 1280, 800, 1);
  await scene.eval('draw("storeRing")');
  await shot(scene, join(dir, 'screenshot-1.png'));
  await scene.eval(`draw('storeSounds', { light: '${looks[0]}', dark: '${looks[1]}' })`);
  await sleep(300);
  await shot(scene, join(dir, 'screenshot-2.png'));
  await size(scene, 440, 280, 1);
  await scene.eval('draw("tile")');
  await shot(scene, join(dir, 'tile.png'));
}

async function filmPopup(): Promise<void> {
  const popup = await openPopup();
  await popup.eval(HAND);
  const point = (sound: string): Promise<[number, number]> =>
    popup.eval(
      `(() => { const r = document.querySelector('[value="${sound}"]').getBoundingClientRect(); return [r.x + r.width * 0.72, r.y + r.height * 0.4]; })()`,
    );

  const clicks = film('popup');
  let from = await point('kalimba');
  for (const sound of ['marimba', 'harp', 'vibraphone', 'kalimba']) {
    const to = await point(sound);
    for (let i = 0; i < 1.9 * FPS; i++) {
      const way = Math.min(1, i / 9);
      const eased = way * way * (3 - 2 * way);
      const x = from[0] + (to[0] - from[0]) * eased;
      const y = from[1] + (to[1] - from[1]) * eased;
      const click = i === 11 ? `document.querySelector('[value="${sound}"]').click();` : '';
      await popup.eval(`hand.style.translate = '${x}px ${y}px'; ${click} advance(${1000 / FPS}); 0`);
      await clicks.add(popup);
    }
    from = to;
  }
  clicks.finish();
}

try {
  if (['icons', 'social', 'hero'].some((name) => wanted(name))) await drawScenes();
  if (wanted('popup')) await filmPopup();
  if (wanted('store')) await drawStore();
} finally {
  await browser.quit();
  removeProfile(profile);
}
