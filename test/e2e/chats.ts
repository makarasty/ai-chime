// All the imitated chats, open in background tabs of one browser, and what the extension did about them.
import { deepEqual, equal } from 'node:assert/strict';
import { type Browser, launch, newProfile, removeProfile, sleep, type Tab } from '../browser.ts';
import { type FakePage, PAGES, serve } from './pages.ts';

export interface Chat {
  url: string;
  tab: Tab;
  page: FakePage;
}
export const ALL = Object.keys(PAGES);

// Seen from outside the background script, at the browser's own functions: which chats it found to have ended and how
// many sounds it started. Its clock can be sent ahead, so that nothing has to wait for "less than ten seconds ago".
const SPY = `
  globalThis.seen = { ended: [], rang: 0, sounds: [] };
  globalThis.ahead = 0; globalThis.jump = 0;
  {
    const now = performance.now.bind(performance);
    performance.now = () => now() + (ahead += jump);
    const ask = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = async (id, message) => {
      const reply = await ask(id, message);
      if (message.type === 'ended?' && reply) seen.ended.push((await chrome.tabs.get(id)).url);
      return reply;
    };
    const tell = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message) => { if (message.type === 'play') { seen.rang++; seen.sounds.push(message.choice.sound); } return tell(message); };
  }
  0`;

export class Chats {
  readonly profile: string;
  browser: Browser;
  list: Chat[] = [];
  #worker: Tab | undefined;

  private constructor(profile: string, browser: Browser) {
    this.profile = profile;
    this.browser = browser;
  }

  static async open(): Promise<Chats> {
    const profile = newProfile();
    const chats = new Chats(profile, await launch({ profile, serve }));
    await chats.watchWorker();
    chats.list = await Promise.all(
      Object.entries(PAGES).map(async ([url, page]) => ({ url, page, tab: await chats.browser.open(url) })),
    );
    await (await chats.browser.open('about:blank')).send('Page.bringToFront'); // all chats are background tabs
    return chats;
  }

  /** To be called again whenever the background script has started anew. */
  async watchWorker(): Promise<void> {
    this.#worker = await this.browser.worker();
    await this.#worker.eval(SPY);
  }

  worker<T = unknown>(code: string): Promise<T> {
    if (!this.#worker) throw new Error('no worker');
    return this.#worker.eval<T>(code);
  }

  /** The clock runs so fast that no two answers count as ending together, or as it should. */
  async apart(apart: boolean): Promise<void> {
    await this.worker(`jump = ${apart ? 10_001 : 0}; ahead += 60_000; 0`);
  }

  async each(step: (chat: Chat) => Promise<unknown>): Promise<void> {
    await Promise.all(this.list.map((chat) => step(chat)));
  }

  /** Does the step in every chat: these must be found ended, once each, with so many sounds in all. */
  async expect(ended: string[], rang: number, step: (chat: Chat) => Promise<unknown>): Promise<void> {
    await this.worker('seen = { ended: [], rang: 0, sounds: [] }; 0');
    await this.each(step);
    const look = (): Promise<{ ended: string[]; rang: number }> => this.worker('seen');
    // A busy machine is late, so news is waited for; then as long again as the extension waits (1.2 s) and more, so
    // that a second ring, or the ring that should not be, is seen too.
    const until = Date.now() + 8000;
    while ((await look()).ended.length < ended.length && Date.now() < until) await sleep(100);
    await sleep(ended.length > 0 ? 1400 : 2200);
    const seen = await look();
    const known = await Promise.all(
      this.list.filter(({ url }) => ended.includes(url)).map(({ tab }) => tab.eval<string>('location.href')),
    );
    deepEqual(seen.ended.toSorted(), known.toSorted());
    equal(seen.rang, rang);
  }

  async titles(expected: string): Promise<void> {
    await this.each(async ({ tab, url }) => {
      equal(await tab.eval('document.title'), expected, url);
    });
  }

  async close(): Promise<void> {
    await this.browser.quit();
    removeProfile(this.profile);
  }
}

const set = (tab: Tab, selector: string, html: string): Promise<unknown> =>
  tab.eval(`document.querySelector('${selector}').innerHTML = ${JSON.stringify(html)}; 0`);

export const writing = ({ tab, page }: Chat): Promise<unknown> => set(tab, '#composer', page.stop);
export const done = ({ tab, page }: Chat): Promise<unknown> => set(tab, '#composer', page.idle);
export async function writeAnswer(chat: Chat): Promise<void> {
  await writing(chat);
  await sleep(100);
  await done(chat);
}

/** Puts these answers on the page, the last one is the newest; the user is typing the next question. */
export async function answers({ tab, page }: Chat, ...texts: string[]): Promise<void> {
  const html = texts.map(
    (text, i) =>
      `<div class="${i < texts.length - 1 ? 'old' : ''}">${page.answer(text.replace('READ', page.read))}</div>`,
  );
  await set(tab, 'main', html.join(''));
  await tab.eval(`document.querySelector('textarea').focus(); 0`);
}

export async function clickOn({ tab }: Chat, selector: string): Promise<void> {
  const [x, y] = await tab.eval<[number, number]>(
    `(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
  for (const type of ['mousePressed', 'mouseReleased']) {
    await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}

/** The user sends a message: Enter, and the page empties the text box and shows the message. */
export async function send({ tab }: Chat, text: string): Promise<void> {
  await tab.eval(
    `{ const box = document.querySelector('textarea'); box.value = ${JSON.stringify(text)}; box.focus(); } 0`,
  );
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  for (const type of ['rawKeyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, ...enter });
  await tab.eval(`document.querySelector('textarea').value = '';
    document.querySelector('main').append(Object.assign(document.createElement('p'), { textContent: ${JSON.stringify(text)} })); 0`);
}

/** Text that grows word by word, as an answer does. The page itself could not: in a hidden tab its timers are slow. */
export async function grow({ tab }: Chat, words: number): Promise<void> {
  await tab.eval(`document.querySelector('main').append(document.createElement('p')); 0`);
  for (let i = 0; i < words; i++) {
    await tab.eval(`document.querySelector('main').lastChild.append('another word '); 0`);
    await sleep(200);
  }
}

export async function pressEscape({ tab }: Chat): Promise<void> {
  for (const type of ['keyDown', 'keyUp']) {
    await tab.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }
}
