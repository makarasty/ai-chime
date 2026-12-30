// Runs the real extension in a headless, muted Chromium on imitated pages of all five sites: node test/e2e.mjs
// Needs CHROMIUM_PATH (or AGENT_BROWSER_EXECUTABLE_PATH): a Chromium that still accepts --load-extension.
// The pages carry the signs from sites.js, so this proves the extension's logic, not that a site still has its signs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROMIUM_PATH ?? process.env.AGENT_BROWSER_EXECUTABLE_PATH;
const profile = mkdtempSync(join(tmpdir(), 'ai-chime-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let browser;
let stage = 'launch';
const deadline = setTimeout(() => { console.error('timed out at:', stage); browser?.proc.kill(); process.exit(1); }, 50_000);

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
    answer: (inner) => `<div data-testid="assistant-message" data-is-streaming="false">text</div>${inner}`,
    read: read('data-testid="action-bar-read-aloud"'),
  },
  'https://gemini.google.com/app/1111111111aaaaaa': {
    stop: '<gem-icon-button class="send-button stop">s</gem-icon-button>', idle: '<gem-icon-button class="send-button">s</gem-icon-button>',
    answer: (inner) => `<model-response>${inner}</model-response>`,
    read: `<gem-icon-button data-test-id="more-menu-button">${menu(read('role="menuitem" data-test-id="tts-button"'))}</gem-icon-button>`,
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
    if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      const page = PAGES[request.url];
      const body = page ? `<!doctype html><textarea></textarea><main></main><div id="composer">${page.idle}</div>` : '';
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
    await tab.send('Page.navigate', { url });
    while (!(await tab.eval(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`))) await sleep(50);
    await sleep(200); // the content script starts right after
    return tab;
  };
  const worker = await attach((target) => target.type === 'service_worker' && target.url.endsWith('/background.js'));
  while (!(await worker.eval('typeof getSettings === "function"'))) await sleep(50);
  return { proc, errors, worker, attach, open, extension: await worker.eval('chrome.runtime.id'), async quit() {
    const exited = new Promise((resolve) => proc.once('exit', resolve));
    await send('Browser.close').catch(() => {});
    await exited;
  } };
}

browser = await launch();
try {
  const { worker } = browser;
  await worker.eval('chime = ((play) => () => { globalThis.count = (globalThis.count ?? 0) + 1; return play(); })(chime)');
  const chimes = () => worker.eval('globalThis.count ?? 0');
  const results = await Promise.all(Object.entries(PAGES).map(async ([url, page]) => [url, page, await browser.open(url)]));
  const each = (step) => Promise.all(results.map(([url, page, tab]) => step(tab, page, url)));
  const show = (tab, html) => tab.eval(`document.querySelector('#composer').innerHTML = ${JSON.stringify(html)}; 0`);
  const expect = async (added, what, step) => {
    const before = await chimes();
    await each(step);
    // All tabs but one are in the background, where Chromium runs timers once a second.
    for (let i = 0; i < 40 && await chimes() - before < added; i++) await sleep(200);
    await sleep(2600);
    assert.equal(await chimes() - before, added, what);
    console.log('ok', what);
  };

  await expect(0, 'page load is silent', async () => {});
  await expect(0, 'writing is silent', (tab, page) => show(tab, page.stop));
  await expect(0, 'a short gap between two steps is silent', async (tab, page) => { await show(tab, page.idle); await sleep(300); await show(tab, page.stop); });
  await expect(5, 'the end of an answer rings once on every site', (tab, page) => show(tab, page.idle));
  await expect(0, 'a stop pressed by the user is silent', async (tab, page) => {
    await show(tab, page.stop);
    const [x, y] = await tab.eval(`(() => { const r = document.querySelector('#composer').firstElementChild.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await show(tab, page.idle);
  });
  await expect(0, 'leaving for another conversation is silent', async (tab, page) => {
    await show(tab, page.stop);
    await sleep(50);
    await tab.eval(`window.first = location.href; history.pushState(0, '', location.href.replace(/1{8,}/, '22222222222')); 0`);
    await show(tab, page.idle);
  });
  await each((tab) => tab.eval(`history.replaceState(0, '', window.first); 0`));

  // Read aloud.
  await worker.eval(`chrome.storage.local.set({ action: 'speak' })`);
  const answers = (tab, page, last) => tab.eval(`document.querySelector('main').innerHTML = ${JSON.stringify(`<div class="old">${page.answer(page.read)}</div>${last}`)}; document.querySelector('textarea').focus(); 0`);
  const finishAnswer = async (tab, page) => { await show(tab, page.stop); await sleep(50); await show(tab, page.idle); };
  await expect(5, 'without a read-aloud button in the last answer it rings, and never reads an older one', async (tab, page) => { await answers(tab, page, page.answer('')); await finishAnswer(tab, page); });
  await each(async (tab, _page, url) => assert.equal(await tab.eval('document.title'), '', url));
  await expect(0, 'read aloud presses the button of the last answer instead of ringing', async (tab, page) => { await answers(tab, page, page.answer(page.read)); await finishAnswer(tab, page); });
  await sleep(4000);
  await each(async (tab, _page, url) => assert.deepEqual(await tab.eval('[document.title, document.activeElement.tagName]'), ['read', 'TEXTAREA'], url));
  console.log('ok each site pressed read aloud exactly once and the focus stayed in the text box');

  // The sound itself, in the page that plays it: running, and neither silent nor clipped.
  await worker.eval('chime()');
  const player = await browser.attach((target) => target.url.endsWith('/offscreen.html'));
  await sleep(200);
  assert.equal(await player.eval('ctx.state'), 'running');
  for (const name of ['bell', 'marimba', 'soft']) {
    const peak = await player.eval(`(async () => { const c = new OfflineAudioContext(1, 48000 * 3, 48000); scheduleSound(c, '${name}', 1); return (await c.startRendering()).getChannelData(0).reduce((a, b) => Math.max(a, Math.abs(b)), 0); })()`);
    assert.ok(peak > 0.1 && peak < 1, `${name}: peak ${peak}`);
    console.log('ok sound', name, 'peak at full volume', peak.toFixed(2));
  }

  // Settings, changed in the popup, survive a browser restart.
  const popup = await browser.open(`chrome-extension://${browser.extension}/popup.html`);
  await popup.send('Page.bringToFront'); // a background tab holds back audio, and a file is saved only once it has played
  await popup.eval(`document.querySelector('[value="marimba"]').click(); const v = document.querySelector('[name="volume"]'); v.value = 0.3; v.dispatchEvent(new Event('change', { bubbles: true })); 0`);
  const wav = Buffer.concat([Buffer.from('RIFF\xac\x06\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x88\x06\0\0', 'latin1'), Buffer.alloc(1672, 128)]);
  await popup.eval(`(async () => { const t = new DataTransfer(); t.items.add(new File([Uint8Array.from(atob('${wav.toString('base64')}'), (c) => c.charCodeAt(0))], 'mine.wav', { type: 'audio/wav' })); const f = document.getElementById('file'); f.files = t.files; f.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(700);
  assert.equal(await popup.eval(`document.getElementById('error').textContent`), '');
  assert.deepEqual(browser.errors, []);
  await browser.quit();
  browser = await launch();
  const saved = await browser.worker.eval('getSettings()');
  assert.deepEqual([saved.action, saved.sound, saved.volume, saved.file.name], ['speak', 'file', 0.3, 'mine.wav']);
  await browser.worker.eval('chime()');
  const ownSound = await browser.attach((target) => target.url.endsWith('/offscreen.html'));
  await ownSound.eval(`playSound(${JSON.stringify(saved)})`);
  assert.deepEqual(browser.errors, []);
  console.log('ok settings and the own sound file survive a browser restart; no errors in any page');
} finally {
  clearTimeout(deadline);
  await browser.quit();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
