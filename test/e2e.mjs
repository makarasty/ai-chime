// Runs the real extension in a headless, muted Chromium on imitated pages of all five sites: node test/e2e.mjs
// Needs CHROMIUM_PATH (or AGENT_BROWSER_EXECUTABLE_PATH): a Chromium that still accepts --load-extension.
// The pages carry the signs from sites.js, so this proves the extension's logic, not that a site still has its signs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Three parts, each in its own browser, at the same time.
const PARTS = ['ringing', 'reading', 'living'];
const part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map((name) => new Promise((resolve) => {
    spawn(process.execPath, [fileURLToPath(import.meta.url), name], { stdio: 'inherit' }).on('exit', resolve);
  })));
  process.exit(codes.some((code) => code !== 0) ? 1 : 0);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH ?? process.env.AGENT_BROWSER_EXECUTABLE_PATH;
const profile = mkdtempSync(join(tmpdir(), 'ai-chime-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let browser;
let stage = 'launch';
const deadline = setTimeout(() => { console.error('timed out at:', stage); browser?.proc.kill(); process.exit(1); }, 55_000);

const menu = (item) => `<button aria-haspopup="menu" onpointerdown="if(!window.m){m=document.body.appendChild(document.createElement('div'));m.innerHTML=this.dataset.item}" data-item="${item.replaceAll('"', '&quot;')}">more</button>`;
const read = (attrs, inner = 'read') => `<button ${attrs} onclick="document.title+='read'+(this.closest('.old')?'-old':'')">${inner}</button>`;
const PAGES = {
  'https://chatgpt.com/c/11111111-aaaa': {
    stop: '<button data-composer-submit data-stop-generating>s</button>', idle: '<button data-composer-submit>s</button>',
    answer: (inner) => `<section data-turn="assistant">${inner}</section>`,
    read: menu(read('role="menuitem" data-testid="voice-play-turn-action-button"')),
  },
  'https://claude.ai/chat/11111111-aaaa': {
    stop: '<button data-testid="chat-input-stop">s</button>', idle: '',
    answer: (inner) => `<div data-testid="assistant-message" data-is-streaming="false">${inner.split(' ')[0]}</div>${inner}`,
    read: read('data-testid="action-bar-read-aloud"'),
  },
  'https://gemini.google.com/app/1111111111aaaaaa': {
    stop: '<gem-icon-button class="send-button stop">s</gem-icon-button>', idle: '<gem-icon-button class="send-button">s</gem-icon-button>',
    answer: (inner) => `<model-response>${inner}</model-response>`,
    read: `<gem-icon-button data-test-id="more-menu-button">${menu(read('role="menuitem" data-test-id="tts-button"'))}</gem-icon-button>`,
  },
  // The newer of the two pages Gemini serves.
  'https://gemini.google.com/app/1111111111bbbbbb': {
    stop: '<button data-test-id="stop-button">s</button>', idle: '',
    answer: (inner) => `<section data-test-id="model-response">${inner}</section>`,
    read: menu(read('role="menuitem" data-test-id="tts-button"')),
  },
  'https://grok.com/c/11111111-aaaa': {
    stop: '<button data-testid="composer-stop">s</button>', idle: '<button data-testid="chat-submit">s</button>',
    answer: (inner) => `<article><div data-testid="response-footer-actions">${inner}</div></article>`,
    read: menu(read('role="menuitem"', '<svg><use href="#icon-sm-speaker-waves"></use></svg>')),
  },
  'https://chat.deepseek.com/a/chat/s/11111111-aaaa': {
    stop: '<div class="ds-button" role="button"><svg><path d="M2 4.88C2 3.68009 2 3.08013"></path></svg>s</div>', idle: '<div class="ds-button" role="button">s</div>',
    answer: (inner) => `<div class="ds-message">${inner}</div>`,
    read: read('aria-label="Read aloud"'),
  },
};
const ALL = Object.keys(PAGES).length;

async function launch() {
  const proc = spawn(exe, ['--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, `--load-extension=${root}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '';
  const url = await new Promise((resolve) => proc.stderr.on('data', (data) => {
    log += data;
    const found = /DevTools listening on (ws:\S+)/.exec(log);
    if (found) resolve(found[1]);
  }));
  const ws = new WebSocket(url);
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
  const pending = new Map();
  const errors = [];
  const loads = new Map();
  let id = 0;
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    stage = `${method} ${JSON.stringify(params).slice(0, 200)}`;
    pending.set(++id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject, method } = pending.get(message.id);
      pending.delete(message.id);
      return message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === 'Page.loadEventFired') loads.get(message.sessionId)?.();
    if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const page = PAGES[request.url];
      const body = page ? `<!doctype html><textarea></textarea><main></main><button aria-haspopup="menu" onpointerdown="document.title+='wrong'">+</button><div id="composer">${page.idle}</div>` : '';
      send('Fetch.fulfillRequest', { requestId, responseCode: page ? 200 : 404, responseHeaders: [{ name: 'content-type', value: 'text/html' }], body: Buffer.from(body).toString('base64') }, message.sessionId);
    }
  });
  const attach = async (match) => {
    for (let i = 0; i < 50; i++) {
      const target = (await send('Target.getTargets')).targetInfos.find(match);
      if (target) {
        const { sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
        await send('Runtime.enable', {}, sessionId);
        return session(sessionId);
      }
      await sleep(100);
    }
    throw new Error('target not found');
  };
  const session = (sessionId) => ({
    id: sessionId,
    send: (method, params) => send(method, params, sessionId),
    async eval(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
  });
  const open = async (url) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const tab = await attach((target) => target.targetId === targetId);
    await tab.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
    await tab.send('Page.enable');
    const loaded = new Promise((resolve) => loads.set(tab.id, resolve));
    await tab.send('Page.navigate', { url });
    await loaded;
    await sleep(200); // the content script starts right after
    return tab;
  };
  const freshWorker = async () => {
    const worker = await attach((target) => target.type === 'service_worker' && target.url.endsWith('/background.js'));
    while (!(await worker.eval('typeof getSettings === "function"'))) await sleep(50);
    return worker;
  };
  const worker = await freshWorker();
  // Helium's bundled ad blocker reloads every tab once its lists are in, about two seconds after a first start.
  if ((await send('Target.getTargets')).targetInfos.some(({ type }) => type === 'background_page')) await sleep(4000);
  return { proc, errors, worker, freshWorker, attach, open, extension: await worker.eval('chrome.runtime.id'), async quit() {
    const exited = new Promise((resolve) => proc.once('exit', resolve));
    await send('Browser.close').catch(() => {});
    await exited;
  } };
}

browser = await launch();
try {
  let { worker } = browser;
  // Counts answers announced and sounds started.
  const watchWorker = () => worker.eval(`
    ended = 0; rang = 0;
    answerEnded = ((f) => (...a) => { ended++; return f(...a); })(answerEnded);
    chime = ((f) => (...a) => { rang++; return f(...a); })(chime);
    0`);
  await watchWorker();
  const tabs = await Promise.all(Object.entries(PAGES).map(async ([url, page]) => [url, page, await browser.open(url)]));
  await (await browser.open('about:blank')).send('Page.bringToFront'); // all chats are background tabs
  const each = (step) => Promise.all(tabs.map(([url, page, tab]) => step(tab, page, url)));
  const show = (tab, html) => tab.eval(`document.querySelector('#composer').innerHTML = ${JSON.stringify(html)}; 0`);
  const answers = (tab, ...list) => tab.eval(`document.querySelector('main').innerHTML = ${JSON.stringify(list.map((html, i) => `<div class="${i < list.length - 1 ? 'old' : ''}">${html}</div>`).join(''))}; document.querySelector('textarea').focus(); 0`);
  const titles = async (expected) => { await each(async (tab, _page, url) => assert.equal(await tab.eval('document.title'), expected, url)); };
  const expect = async (counts, what, step) => {
    const before = await worker.eval('[ended, rang]');
    await each(step);
    await sleep(2200);
    const after = await worker.eval('[ended, rang]');
    assert.deepEqual([after[0] - before[0], after[1] - before[1]], counts, what);
    console.log('ok', what);
  };
  const clickOn = async (tab, selector) => {
    const [x, y] = await tab.eval(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const write = async (tab, page, ms = 100) => { await show(tab, page.stop); await sleep(ms); await show(tab, page.idle); };

  if (part === 'ringing') {
    await expect([0, 0], 'page load is silent', async () => {});
    await expect([0, 0], 'writing is silent', (tab, page) => show(tab, page.stop));
    await expect([0, 0], 'a short gap between two steps is silent', async (tab, page) => { await show(tab, page.idle); await sleep(300); await show(tab, page.stop); });
    await expect([0, 0], 'two gaps in a row are silent, though together they last 1.2 s', async (tab, page) => {
      for (const ms of [40, 1160]) { await show(tab, page.idle); await sleep(ms); await show(tab, page.stop); await sleep(30); }
    });
    await expect([ALL, ALL], 'the end of an answer is announced once on every site', (tab, page) => show(tab, page.idle));
    await expect([0, 0], 'a stop pressed by the user is silent', async (tab, page) => {
      await show(tab, page.stop);
      await clickOn(tab, '#composer > *');
      await sleep(100);
      await show(tab, page.idle);
    });
    await expect([0, 0], 'leaving for a finished conversation is silent, also when the old button stays for a moment', async (tab, page) => {
      await show(tab, page.stop);
      await sleep(50);
      await tab.eval(`window.first = location.href; history.pushState(0, '', location.href.replace(/1{8,}/, '22222222222')); 0`);
      await show(tab, page.stop);
      await sleep(300);
      await show(tab, page.idle);
    });
    await expect([ALL, ALL], 'the end is announced after a move to a conversation that is still being written', async (tab, page) => {
      await show(tab, page.stop);
      await sleep(50);
      await tab.eval(`history.replaceState(0, '', window.first); 0`);
      await show(tab, page.stop);
      await sleep(3300);
      await show(tab, page.idle);
    });

    await expect([ALL, ALL], 'the end is announced when the old button goes before the new one comes', async (tab, page) => {
      await show(tab, page.stop);
      await sleep(50);
      await tab.eval(`history.replaceState(0, '', location.href.replace(/1{8,}/, '33333333333')); 0`);
      await show(tab, page.stop);
      await sleep(200);
      await show(tab, page.idle);
      await sleep(400);
      await show(tab, page.stop);
      await sleep(500);
      await show(tab, page.idle);
    });
    await expect([ALL, ALL], 'Escape before a short gap does not silence the end', async (tab, page) => {
      await show(tab, page.stop);
      for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await show(tab, page.idle);
      await sleep(300);
      await show(tab, page.stop);
      await sleep(1700);
      await show(tab, page.idle);
    });
    await expect([0, 0], 'going back from a conversation without a name is silent', async (tab, page) => {
      await tab.eval(`history.pushState(0, '', '/?temporary'); 0`);
      await show(tab, page.stop);
      await sleep(100);
      await tab.eval('history.back()');
      await sleep(300);
      await show(tab, page.idle);
    });

  }

  if (part === 'reading') {
    await worker.eval(`chrome.storage.local.set({ ring: false, speak: true })`);
    await each((tab, page) => answers(tab, page.answer(`one ${page.read}`)));
    await expect([ALL, ALL], 'an answer that failed rings and does not read the one before it', (tab, page) => write(tab, page));
    await titles('');
    await expect([ALL, ALL], 'an answer without a read-aloud button rings, and never reads an older one', async (tab, page) => {
      await show(tab, page.stop);
      await answers(tab, page.answer(`one ${page.read}`), page.answer('two'));
      await sleep(100);
      await show(tab, page.idle);
    });
    await titles('');
    await expect([ALL, 0], 'read aloud presses the button of the new answer instead of ringing', async (tab, page, url) => {
      // One after another, as if the voice of the one before had ended.
      await sleep(Object.keys(PAGES).indexOf(url) * 1500);
      setTimeout(() => worker.eval('spokeAt = -Infinity'), 500);
      await show(tab, page.stop);
      await answers(tab, page.answer(`one ${page.read}`), page.answer(`three ${page.read}`));
      await sleep(100);
      await show(tab, page.idle);
    });
    await titles('read');
    await each(async (tab, _page, url) => assert.equal(await tab.eval('document.activeElement.tagName'), 'TEXTAREA', url));
    console.log('ok each site pressed it exactly once and the focus stayed in the text box');

    await worker.eval('spokeAt = -Infinity');
    await expect([ALL, ALL - 1], 'of answers that end together one is read aloud, also when it repeats an older one', async (tab, page) => {
      await show(tab, page.stop);
      await answers(tab, page.answer(`one ${page.read}`), page.answer(`three ${page.read}`), page.answer(`three ${page.read}`));
      await sleep(100);
      await show(tab, page.idle);
    });

    await worker.eval('chrome.storage.local.set({ ring: true })');
    await expect([ALL, ALL], 'with both on, all ring and one is read aloud too', async (tab, page) => {
      await worker.eval('spokeAt = -Infinity');
      await tab.eval(`document.title = ''; 0`);
      await show(tab, page.stop);
      await answers(tab, page.answer(`four ${page.read}`));
      await sleep(100);
      await show(tab, page.idle);
    });
    await sleep(1500);
    const read = [];
    await each(async (tab) => { read.push(await tab.eval('document.title')); });
    assert.deepEqual(read.sort(), [...Array(ALL - 1).fill(''), 'read']);

    await worker.eval('chrome.storage.local.set({ speak: false, always: false })');
    const [[, page, front]] = tabs;
    await front.send('Page.bringToFront');
    await front.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await expect([ALL, ALL - 1], 'with "even when the chat is open in front of me" off, only that chat is silent', (tab, p) => write(tab, p));
    await worker.eval('chrome.storage.local.set({ always: true })');
    await expect([ALL, ALL], 'with it on, that chat rings too', (tab, p) => write(tab, p));
    await worker.eval('chrome.storage.local.set({ ring: false })');
    await expect([ALL, 0], 'with both off it is silent', (tab, p) => write(tab, p));
  }

  if (part === 'living') {
    // An updated extension takes over the tabs that are already open.
    const extensions = await browser.open('chrome://extensions');
    await extensions.eval(`(async () => { for (const on of [false, true]) await chrome.management.setEnabled('${browser.extension}', on); })()`);
    await sleep(1500);
    worker = await browser.freshWorker();
    await watchWorker();
    await expect([ALL, ALL], 'after the extension is turned off and on the open tabs still work, without a reload', (tab, p) => write(tab, p));
    await extensions.eval('chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })'); // else a reloaded one stays off
    await worker.eval('setTimeout(() => chrome.runtime.reload(), 50); 0');
    await sleep(1500);
    worker = await browser.freshWorker();
    await watchWorker();
    await expect([ALL, ALL], 'after an update of the extension the open tabs still work, without a reload', (tab, p) => write(tab, p));

    // The sound itself, in the page that plays it: running, and neither silent nor clipped.
    await worker.eval('getSettings().then((s) => { rangAt = -Infinity; return chime(s); })');
    const player = await browser.attach((target) => target.url.endsWith('/offscreen.html'));
    await sleep(200);
    assert.equal(await player.eval('ctx.state'), 'running');
    for (const name of await player.eval('Object.keys(SOUNDS)')) {
      const peak = await player.eval(`(async () => { const c = new OfflineAudioContext(1, 48000 * 3, 48000); scheduleSound(c, '${name}', 1); return (await c.startRendering()).getChannelData(0).reduce((a, b) => Math.max(a, Math.abs(b)), 0); })()`);
      assert.ok(peak > 0.1 && peak < 1, `${name}: peak ${peak}`);
      console.log('ok sound', name, 'peak at full volume', peak.toFixed(2));
    }

    // Settings, changed in the popup, survive a browser restart.
    const popup = await browser.open(`chrome-extension://${browser.extension}/popup.html`);
    await popup.send('Page.bringToFront'); // a background tab holds back audio
    await popup.eval(`document.querySelector('[name="speak"]').click(); document.querySelector('[value="marimba"]').click(); const v = document.querySelector('[name="volume"]'); v.value = 0.3; v.dispatchEvent(new Event('change', { bubbles: true })); 0`);
    // Clicking through the sounds: each click is heard at once and the last one stays.
    const heard = await popup.eval(`(async () => {
      const list = [];
      playSound = ((f) => (s) => { list.push(s.sound); return f(s); })(playSound);
      for (const radio of document.querySelectorAll('[name="sound"]')) { radio.click(); await new Promise((r) => setTimeout(r, 80)); }
      return [list, Object.keys(SOUNDS), (await getSettings()).sound, ctx.state];
    })()`);
    assert.deepEqual([heard[0], heard[2], heard[3]], [heard[1], heard[1].at(-1), 'running']);
    const wav = Buffer.concat([Buffer.from('RIFF\xac\x06\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x88\x06\0\0', 'latin1'), Buffer.from(Array.from({ length: 1672 }, (_, i) => 128 + 40 * Math.sin(i / 3)))]);
    await popup.eval(`(async () => { const t = new DataTransfer(); t.items.add(new File([Uint8Array.from(atob('${wav.toString('base64')}'), (c) => c.charCodeAt(0))], 'mine.wav', { type: 'audio/wav' })); const f = document.getElementById('file'); f.files = t.files; f.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(700);
    assert.deepEqual(await popup.eval(`[document.getElementById('error').textContent, document.querySelector('[value="file"] ~ span').textContent, form.elements.sound.value]`), ['', 'mine.wav', 'file']);
    const drawn = await popup.eval(`[...document.querySelectorAll('canvas')].map((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v))`);
    assert.deepEqual(drawn, Array(9).fill(true));
    assert.deepEqual(browser.errors, []);
    await browser.quit();
    browser = await launch();
    const saved = await browser.worker.eval('getSettings()');
    assert.deepEqual([saved.speak, saved.sound, saved.volume, saved.file.name], [true, 'file', 0.3, 'mine.wav']);
    await browser.worker.eval('getSettings().then(chime)');
    const ownSound = await browser.attach((target) => target.url.endsWith('/offscreen.html'));
    await ownSound.eval(`playSound(${JSON.stringify(saved)})`);
    assert.deepEqual(browser.errors, []);
    console.log('ok settings and the own sound file survive a browser restart; no errors in any page');
  }
} finally {
  clearTimeout(deadline);
  await browser.quit();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
