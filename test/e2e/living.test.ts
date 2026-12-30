import { deepEqual, equal, ok } from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';
import type { Settings } from '../../src/shared/settings.ts';
import { SOUND_NAMES } from '../../src/shared/sounds.ts';
import { launch, sleep, type Tab } from '../browser.ts';
import { ALL, Chats, writeAnswer } from './chats.ts';

let chats: Chats;
beforeAll(async () => {
  chats = await Chats.open();
});
afterAll(() => chats.close());

const settings = (): Promise<Settings> => chats.worker<Settings>('chrome.storage.local.get()');

// Before the page's own code: every sound that starts for the ears (not for a drawing), and every sound measured.
const LISTEN = `
  globalThis.heard = []; globalThis.peaks = [];
  for (const type of [OscillatorNode, AudioBufferSourceNode]) {
    const { start } = type.prototype;
    type.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) heard.push([this.constructor.name, this.context]);
      return start.apply(this, args);
    };
  }
  {
    const render = OfflineAudioContext.prototype.startRendering;
    OfflineAudioContext.prototype.startRendering = async function () {
      const buffer = await render.call(this);
      peaks.push(buffer.getChannelData(0).reduce((max, v) => Math.max(max, Math.abs(v)), 0));
      return buffer;
    };
  }
  0`;
const heard = (tab: Tab): Promise<{ count: number; types: string[]; states: string[] }> =>
  tab.eval(
    '({ count: heard.length, types: [...new Set(heard.map(([t]) => t))], states: [...new Set(heard.map(([, c]) => c.state))] })',
  );

test('after the extension is turned off and on, and after its update, the open tabs work without a reload', async () => {
  const extensions = await chats.browser.open('chrome://extensions');
  await extensions.eval(
    `(async () => { for (const on of [false, true]) await chrome.management.setEnabled('${chats.browser.id}', on); })()`,
  );
  await sleep(1500);
  await chats.watchWorker();
  await chats.expect(ALL, 1, writeAnswer);

  // Without this a reloaded one stays off.
  await extensions.eval('chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })');
  await chats.worker('setTimeout(() => chrome.runtime.reload(), 50); 0');
  await sleep(1500);
  await chats.watchWorker();
  await chats.expect(ALL, 1, writeAnswer);
});

test('the sound is played by a running audio context', async () => {
  // The answers above have already opened the page that plays it.
  const player = await chats.browser.attach(({ url }) => url.endsWith('/offscreen/index.html'));
  await player.eval(LISTEN);
  await chats.apart(false);
  await chats.expect(ALL, 1, writeAnswer);
  const { count, states } = await heard(player);
  ok(count > 0);
  deepEqual(states, ['running']);
});

test('the settings: every sound is heard at a click, is neither silent nor clipped, and all is kept', async () => {
  const popup = await chats.browser.open(`chrome-extension://${chats.browser.id}/popup/index.html`, async (tab) => {
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: LISTEN });
    await tab.send('Page.bringToFront'); // a background tab holds back audio
  });
  await sleep(1000);
  const peaks = await popup.eval<number[]>('peaks');
  equal(peaks.length, SOUND_NAMES.length);
  for (const peak of peaks) ok(peak > 0.1 && peak < 1, `peak ${peak}`);

  for (const name of SOUND_NAMES) {
    await popup.eval(`heard = []; document.querySelector('[value="${name}"]').click(); 0`);
    await sleep(80);
    const { count, states } = await heard(popup);
    ok(count > 0, name);
    deepEqual(states, ['running'], name);
    equal((await settings()).sound, name);
  }

  await popup.eval(`document.querySelector('[name="speak"]').click();
    { const v = document.querySelector('[name="volume"]'); v.value = 0.3; v.dispatchEvent(new Event('change')); } 0`);

  // A tenth of a second of a tone, as a file of the user's own.
  const samples = Array.from({ length: 1672 }, (_, i) => 128 + 40 * Math.sin(i / 3));
  const header =
    'RIFF\u00AC\u0006\0\0WAVEfmt \u0010\0\0\0\u0001\0\u0001\0\u0040\u001F\0\0\u0040\u001F\0\0\u0001\0\u0008\0data\u0088\u0006\0\0';
  const wav = Buffer.concat([Buffer.from(header, 'latin1'), Buffer.from(samples)]).toString('base64');
  const choose = (name: string, base64: string): Promise<unknown> =>
    popup.eval(`{
      const files = new DataTransfer();
      files.items.add(new File([Uint8Array.from(atob('${base64}'), (c) => c.charCodeAt(0))], '${name}'));
      const input = document.getElementById('file');
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } 0`);
  await choose('notes.txt', btoa('not a sound'));
  await sleep(300);
  ok((await popup.eval<string>(`document.getElementById('error').textContent`)).length > 0, 'a bad file is refused');
  equal((await settings()).file, null);
  await choose('mine.wav', wav);
  await sleep(700);
  deepEqual(
    await popup.eval(
      `[document.getElementById('error').textContent, document.querySelector('[value="file"] ~ span').textContent, document.querySelector('[value="file"]').checked]`,
    ),
    ['', 'mine.wav', true],
  );
  deepEqual(
    await popup.eval(
      `[...document.querySelectorAll('canvas')].map((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean))`,
    ),
    Array.from({ length: SOUND_NAMES.length + 1 }, () => true),
  );

  // A sound of its own for one site, and back.
  const pick = (host: string, value: string): Promise<unknown> =>
    popup.eval(`{ const list = document.querySelector('#site'); list.value = '${host}'; list.dispatchEvent(new Event('change')); }
      document.querySelector('[value="${value}"]').click(); 0`);
  await pick('claude.ai', 'harp');
  await pick('grok.com', 'bowl');
  await pick('grok.com', 'same');
  await sleep(200);
  const { sound, sites } = await settings();
  deepEqual([sound, sites], ['file', { 'claude.ai': { sound: 'harp', file: null } }]);
  deepEqual(
    await popup.eval(`[document.querySelector('[value="same"]').checked, document.querySelector('[value="file"]')]`),
    [true, null],
  );
  deepEqual(chats.browser.errors, []);
});

test('the settings and the own file survive a browser restart, and the file is what plays', async () => {
  await chats.browser.quit();
  chats.browser = await launch({ profile: chats.profile });
  await chats.watchWorker();
  const { speak, sound, volume, file } = await settings();
  deepEqual([speak, sound, volume, file?.name], [true, 'file', 0.3, 'mine.wav']);
  const player = await chats.browser.open(
    `chrome-extension://${chats.browser.id}/offscreen/index.html`,
    async (tab) => {
      await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: LISTEN });
      await tab.send('Page.bringToFront');
    },
  );
  await chats.worker(
    `chrome.storage.local.get().then(({ sound, file, volume }) => chrome.runtime.sendMessage({ type: 'play', choice: { sound, file }, volume }))`,
  );
  await sleep(500);
  deepEqual((await heard(player)).types, ['AudioBufferSourceNode']);
  deepEqual(chats.browser.errors, []);
});
