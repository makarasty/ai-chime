import { deepEqual, equal } from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';
import type { Settings } from '../../src/shared/settings.ts';
import { sleep } from '../browser.ts';
import { ALL, answers, type Chat, Chats, done, writeAnswer, writing } from './chats.ts';

let chats: Chats;
beforeAll(async () => {
  chats = await Chats.open();
});
afterAll(() => chats.close());

const change = (settings: Partial<Settings>): Promise<unknown> =>
  chats.worker(`chrome.storage.local.set(${JSON.stringify(settings)})`);
const clearTitles = (): Promise<void> => chats.each(({ tab }) => tab.eval(`document.title = ''; 0`));

async function finish(chat: Chat, ...texts: string[]): Promise<void> {
  await writing(chat);
  await answers(chat, ...texts);
  await sleep(100);
  await done(chat);
}
async function readOnce(): Promise<void> {
  const titles: string[] = [];
  await chats.each(async ({ tab }) => {
    titles.push(await tab.eval<string>('document.title'));
  });
  deepEqual(titles.toSorted(), [...ALL.slice(1).map(() => ''), 'read']);
}

test('an answer that failed rings and does not read the one before it', async () => {
  await change({ ring: false, speak: true });
  await chats.apart(true);
  await chats.each((chat) => answers(chat, 'one READ'));
  await chats.expect(ALL, ALL.length, writeAnswer);
  await chats.titles('');
});

test('an answer without a read-aloud button rings, and an older one is not read', async () => {
  await chats.expect(ALL, ALL.length, (chat) => finish(chat, 'one READ', 'two'));
  await chats.titles('');
});

test('on every site the button of the new answer is pressed exactly once, without a ring, and the focus stays', async () => {
  await chats.expect(ALL, 0, (chat) => finish(chat, 'one READ', 'three READ'));
  await chats.titles('read');
  await chats.each(async ({ tab, url }) => {
    equal(await tab.eval('document.activeElement.tagName'), 'TEXTAREA', url);
  });
});

test('of answers that end together one is read and the rest ring once, also when one repeats an older one', async () => {
  await chats.apart(false);
  await clearTitles();
  await chats.expect(ALL, 1, (chat) => finish(chat, 'one READ', 'three READ', 'three READ'));
  await readOnce();
});

test('with both on it rings, then one is read', async () => {
  await change({ ring: true });
  await clearTitles();
  await chats.apart(false);
  await chats.expect(ALL, 1, (chat) => finish(chat, 'four READ'));
  await sleep(1500);
  await readOnce();
});

test('"even when I have this chat open" off: only that chat is silent; on: it rings too', async () => {
  const [front] = chats.list;
  if (!front) throw new Error('no chats');
  await chats.apart(true);
  await change({ speak: false, always: false });
  await front.tab.send('Page.bringToFront');
  await front.tab.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await chats.expect(ALL, ALL.length - 1, writeAnswer);
  await change({ always: true });
  await chats.expect(ALL, ALL.length, writeAnswer);
});

test('a site rings with its own sound, the others with the common one', async () => {
  await change({ ring: true, sites: { 'claude.ai': { sound: 'harp', file: null } } });
  await chats.expect(ALL, ALL.length, writeAnswer);
  const sounds = await chats.worker<string[]>('seen.sounds');
  deepEqual(sounds.toSorted(), ['harp', ...ALL.slice(1).map(() => 'kalimba')]);
});

test('with both off it is silent', async () => {
  await change({ ring: false });
  await chats.expect(ALL, 0, writeAnswer);
});
