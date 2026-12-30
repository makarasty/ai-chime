import { deepEqual } from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';
import { sleep } from '../browser.ts';
import { ALL, Chats, clickOn, done, pressEscape, writeAnswer, writing } from './chats.ts';

let chats: Chats;
beforeAll(async () => {
  chats = await Chats.open();
  await chats.apart(true);
});
afterAll(() => chats.close());

test('a page load is silent', () => chats.expect([], 0, async () => {}));

test('writing is silent, and so is a short gap between two steps', async () => {
  await chats.expect([], 0, async (chat) => {
    await writing(chat);
    await sleep(200);
    await done(chat);
    await sleep(300);
    await writing(chat);
  });
});

test('two gaps in a row are silent, though together they last 1.2 s', async () => {
  await chats.expect([], 0, async (chat) => {
    for (const ms of [40, 1160]) {
      await done(chat);
      await sleep(ms);
      await writing(chat);
      await sleep(30);
    }
  });
});

test('the end of an answer rings once', () => chats.expect(ALL, ALL.length, done));

test('answers that end together ring once in all', async () => {
  await chats.apart(false);
  await chats.expect(ALL, 1, writeAnswer);
  await chats.apart(true);
});

test('a stop pressed by the user is silent', async () => {
  await chats.expect([], 0, async (chat) => {
    await writing(chat);
    await clickOn(chat, '#composer > *');
    await sleep(100);
    await done(chat);
  });
});

test('Escape right before the end is silent', async () => {
  await chats.expect([], 0, async (chat) => {
    await writing(chat);
    await pressEscape(chat);
    await sleep(100);
    await done(chat);
  });
});

test('Escape before a short gap does not silence the end', async () => {
  await chats.expect(ALL, ALL.length, async (chat) => {
    await writing(chat);
    await pressEscape(chat);
    await done(chat);
    await sleep(300);
    await writing(chat);
    await sleep(1700);
    await done(chat);
  });
});

test('a ring that comes while the page that plays it is still being made waits for it', async () => {
  // Made slowly, so that the other rings are sure to come meanwhile.
  await chats.worker(`(async () => {
    if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
    globalThis.early = 0;
    let made = false;
    const make = chrome.offscreen.createDocument.bind(chrome.offscreen);
    chrome.offscreen.createDocument = async (page) => { await make(page); await new Promise((r) => { setTimeout(r, 1000); }); made = true; };
    const tell = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (message) => { if (!made) early++; return tell(message); };
  })()`);
  await chats.expect(ALL, ALL.length, async (chat) => {
    await sleep(chats.list.indexOf(chat) * 100);
    await writeAnswer(chat);
  });
  deepEqual([await chats.worker('early'), chats.browser.errors], [0, []]);
});
