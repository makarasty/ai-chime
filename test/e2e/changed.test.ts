// The day after a site has changed its page: none of its signs is there any more.
import { deepEqual, equal, match } from 'node:assert/strict';
import { afterAll, beforeAll, test } from 'vitest';
import { sleep } from '../browser.ts';
import { ALL, type Chat, Chats, clickOn, done, grow, send, writing } from './chats.ts';

let chats: Chats;
beforeAll(async () => {
  chats = await Chats.open();
  await chats.apart(true);
});
afterAll(() => chats.close());

const button = ({ tab }: Chat, html: string): Promise<unknown> =>
  tab.eval(`document.querySelector('#composer').innerHTML = ${JSON.stringify(html)}; 0`);

test('a new button that looks like "stop" is enough', async () => {
  await chats.expect(ALL, ALL.length, async (chat) => {
    await send(chat, 'why?');
    await button(chat, '<button aria-label="Stop response">x</button>');
    await sleep(1500);
    await button(chat, '');
  });
});

test('and pressing it is silent', async () => {
  await chats.expect([], 0, async (chat) => {
    await send(chat, 'why?');
    await button(chat, '<button data-testid="new-stop-key">stop</button>');
    await clickOn(chat, '#composer > *');
    await button(chat, '');
  });
});

test('with no such button, text that grew and then stopped is enough', async () => {
  await chats.expect(ALL, ALL.length, async (chat) => {
    await send(chat, 'why?');
    await grow(chat, 8);
  });
});

test('text that grows without a message sent, and a message without an answer, are silent', async () => {
  await chats.expect([], 0, async (chat) => {
    await grow(chat, 8);
    await sleep(3000);
    await send(chat, 'a long enough message that stays without any answer at all');
    await sleep(4500);
  });
});

test('the settings say which sites have changed, until their own sign is seen again', async () => {
  const saved = (): Promise<string[]> =>
    chats.worker(
      `chrome.storage.local.get().then((all) => Object.keys(all).filter((key) => key.startsWith('changed:')))`,
    );
  equal((await saved()).length, 5);
  const popup = await chats.browser.open(`chrome-extension://${chats.browser.id}/popup/index.html`);
  match(
    await popup.eval<string>(`document.querySelector('#changed').innerText`),
    /ChatGPT, Claude, Gemini, Grok, DeepSeek/u,
  );
  const [chatgpt] = chats.list;
  await chats.expect(ALL.slice(0, 1), 1, async (chat) => {
    if (chat !== chatgpt) return;
    await writing(chat);
    await sleep(100);
    await done(chat);
  });
  deepEqual((await saved()).includes('changed:chatgpt.com'), false);
  deepEqual(chats.browser.errors, []);
});
