// The user moves to another conversation in the same tab while an answer is being written.
import { afterAll, beforeAll, test } from 'vitest';
import { sleep } from '../browser.ts';
import { ALL, Chats, done, writing } from './chats.ts';

let chats: Chats;
beforeAll(async () => {
  chats = await Chats.open();
  await chats.apart(true);
});
afterAll(() => chats.close());

const goTo = (path: string): string => `history.replaceState(0, '', ${path}); 0`;

test('leaving for a finished one is silent, also when the old button stays for a moment', async () => {
  await chats.expect([], 0, async (chat) => {
    await writing(chat);
    await sleep(50);
    await chat.tab.eval(
      `window.first = location.href; history.pushState(0, '', location.href.replace(/1{8,}/, '22222222222')); 0`,
    );
    await writing(chat);
    await sleep(300);
    await done(chat);
  });
});

test('the end rings after a move to one that is still being written', async () => {
  await chats.expect(ALL, ALL.length, async (chat) => {
    await writing(chat);
    await sleep(50);
    await chat.tab.eval(goTo('window.first'));
    await writing(chat);
    await sleep(3300);
    await done(chat);
  });
});

test('the end rings when the old button goes before the new one comes', async () => {
  await chats.expect(ALL, ALL.length, async (chat) => {
    await writing(chat);
    await sleep(50);
    await chat.tab.eval(goTo(`location.href.replace(/1{8,}/, '33333333333')`));
    await writing(chat);
    await sleep(200);
    await done(chat);
    await sleep(400);
    await writing(chat);
    await sleep(500);
    await done(chat);
  });
});

test('going back from one without a name is silent', async () => {
  await chats.expect([], 0, async (chat) => {
    await chat.tab.eval(`history.pushState(0, '', '/?temporary'); 0`);
    await writing(chat);
    await sleep(100);
    await chat.tab.eval('history.back()');
    await sleep(300);
    await done(chat);
  });
});
