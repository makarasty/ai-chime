// The extension on the real sites, by hand: node test/live.ts [host...]
// A window opens on a profile of its own, tmp/signed-in: sign in there once (without this script), close it, run this.
// It asks every site two short questions, leaves the tab, and says what the extension did.
import { join } from 'node:path';
import { type Site, SITES } from '../src/shared/sites.ts';
import { launch, sleep, type Tab } from './browser.ts';

const START: Record<string, string> = { 'claude.ai': '/new', 'gemini.google.com': '/app' };
const only = process.argv.slice(2);
const sites = SITES.filter(({ host }) => only.length === 0 || only.includes(host));

const browser = await launch({ profile: join(import.meta.dirname, '../tmp/signed-in'), window: true });
const worker = await browser.worker();
const saved = await worker.eval<Record<string, unknown>>('chrome.storage.local.get()');
await worker.eval(`
  globalThis.log = [];
  {
    const ask = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = async (id, message) => {
      const reply = await ask(id, message);
      log.push([new URL((await chrome.tabs.get(id)).url).hostname, message.type, JSON.stringify(reply)]);
      return reply;
    };
    const tell = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message) => { log.push(['', message.type, '']); return tell(message); };
  }
  0`);

async function ask(tab: Tab, question: string): Promise<void> {
  await tab.send('Page.bringToFront');
  await sleep(500);
  await tab.eval(
    `[...document.querySelectorAll('[contenteditable="true"], textarea')].find((el) => el.checkVisibility()).focus(); 0`,
  );
  await tab.send('Input.insertText', { text: question });
  await sleep(700);
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
  await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
}

const blank = await browser.open('about:blank');

/** One question, answered in a hidden tab. */
async function turn(site: Site, tab: Tab, speak: boolean): Promise<void> {
  await worker.eval(`log = []; chrome.storage.local.set({ ring: ${!speak}, speak: ${speak} })`);
  await ask(tab, speak ? 'And in one short sentence?' : 'In about 60 words: why does the sea have tides?');
  await sleep(300);
  await blank.send('Page.bringToFront');
  let written = false;
  const ended = (): Promise<boolean> =>
    worker.eval(`log.some(([, type, reply]) => type === 'ended?' && reply !== 'false')`);
  const until = Date.now() + 25_000;
  while (!(await ended()) && Date.now() < until) {
    written ||= await tab.eval<boolean>(`document.querySelector(${JSON.stringify(site.stop)}) !== null`);
    await sleep(200);
  }
  await sleep(speak ? 4000 : 2500);
  console.log(
    site.host,
    speak ? 'read aloud' : 'ring',
    '| sign seen:',
    written,
    '|',
    JSON.stringify(await worker.eval('log')),
  );
}

async function visit(site: Site): Promise<void> {
  const late = sleep(20_000).then(() => {
    throw new Error('did not load');
  });
  const tab = await Promise.race([browser.open(`https://${site.host}${START[site.host] ?? '/'}`), late]);
  await sleep(4000);
  await turn(site, tab, false);
  await turn(site, tab, true);
}

try {
  for (const site of sites) {
    await visit(site).catch((error: unknown) => {
      console.log(site.host, String(error));
    });
  }
} finally {
  await worker.eval(`chrome.storage.local.clear().then(() => chrome.storage.local.set(${JSON.stringify(saved)}))`);
  await browser.quit();
}
