// Watches the page and tells the background script what it sees; what to do about it is decided there.
import type { Gone, ToPage } from '../shared/messages.ts';
import { SITES, type Site } from '../shared/sites.ts';
import { AnswerWatch } from './answer-watch.ts';
import { Page } from './page.ts';
import { readAloud } from './read-aloud.ts';

declare global {
  var aiChime: true | undefined;
}

function start(site: Site): void {
  const page = new Page(site, () => {
    check();
  });
  const watch = new AnswerWatch(page, (at) => {
    chrome.runtime.sendMessage<Gone>({ type: 'gone', at }).catch(() => {});
  });

  chrome.runtime.onMessage.addListener((message: ToPage, _sender, reply) => {
    if (message.type === 'ended?') reply(watch.endingAt(message.at));
    else {
      void readAloud(page, watch)
        .catch(() => false)
        .then(reply);
    }
    // True keeps the line open for a later reply; the types miss it.
    return message.type === 'speak'; // oxlint-disable-line typescript/strict-void-return
  });

  watch.watchUser();
  const observer = new MutationObserver((changes) => {
    page.guess.notice(changes);
    check();
  });
  function check(): void {
    // The types say it is always there; it goes when the extension is updated or turned off.
    if ((chrome.runtime as Partial<typeof chrome.runtime> | undefined)?.id === undefined) {
      watch.drop(); // a new copy watches this page
      observer.disconnect();
      return;
    }
    watch.check();
  }
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  check();
}

const site = SITES.find(({ host }) => location.hostname === host);
// An installed or updated extension is also put into tabs that are already open: never twice into one page.
if (site && !globalThis.aiChime) {
  globalThis.aiChime = true;
  start(site);
}
