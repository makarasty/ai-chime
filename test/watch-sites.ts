// Have the sites changed? Run every day by .github/workflows/sites.yml, signed in nowhere: node test/watch-sites.ts
// 1. The signs of sites.ts are looked for in the scripts each site sends to a visitor.
// 2. Where a visitor may ask without an account, one question is asked and the extension has to notice the end.
// A site that shows a check for robots or a sign-in is reported as "not seen": nothing is done to get past it.
import { appendFileSync } from 'node:fs';
import { type Site, SITES } from '../src/shared/sites.ts';
import { type Browser, launch, newProfile, removeProfile, sleep, type Tab } from './browser.ts';

const OPEN = new Set(['chatgpt.com', 'gemini.google.com']);
const MAX_SCRIPTS = 1500;

/** The names inside a selector: [data-testid="composer-stop"] is known by composer-stop, .ds-message by ds-message. */
const inside = (selector: string): string[] => [
  ...new Set(
    [...selector.matchAll(/="(?<value>[^"]{4,})"|(?<attribute>data-[\w-]{8,})|\.(?<name>[a-z][\w-]{4,})/gu)].map(
      ({ groups }) => groups?.['value'] ?? groups?.['attribute'] ?? groups?.['name'] ?? '',
    ),
  ),
];
const names = ({ stop, answer, read, more = '' }: Site): Record<string, string[]> => ({
  stop: inside(stop),
  answer: inside(answer),
  read: inside(read),
  more: inside(more),
});

/** Which of the words are in the page's scripts, following the names of further scripts inside them. */
const search = (tab: Tab, words: string[]): Promise<{ scripts: number; found: string[] }> =>
  tab.eval(`(async () => {
    const words = ${JSON.stringify(words)}, found = new Set(), seen = new Set();
    const isScript = (url) => /\\.m?js(\\?|$)|\\/_\\/js\\//.test(url);
    let next = [...performance.getEntriesByType('resource').map((r) => r.name), ...[...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href)].filter(isScript);
    const until = Date.now() + 45000;
    while (next.length && seen.size < ${MAX_SCRIPTS} && Date.now() < until) {
      const batch = [...new Set(next)].filter((url) => !seen.has(url)).slice(0, 40);
      next = next.filter((url) => !seen.has(url) && !batch.includes(url));
      await Promise.all(batch.map(async (url) => {
        seen.add(url);
        const text = await fetch(url).then((r) => (r.ok ? r.text() : '')).catch(() => '');
        for (const word of words) if (text.includes(word)) found.add(word);
        for (const [, name] of text.matchAll(/["'\`]((?:\\.{0,2}\\/)?[\\w./-]+\\.js)["'\`]/g)) {
          const base = name.startsWith('.') || name.startsWith('/') ? url : url.slice(0, url.lastIndexOf('/') + 1) + 'x';
          try { next.push(new URL(name, base).href); } catch {}
        }
      }));
    }
    return { scripts: seen.size, found: [...found] };
  })()`);

/** Asks a question as a visitor: did the extension see the end, and by the site's own sign? */
async function ask(browser: Browser, site: Site, tab: Tab): Promise<string> {
  const worker = await browser.worker();
  await worker.eval(`globalThis.ends = 0; {
    const tell = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = async (id, message) => { const reply = await tell(id, message); if (message.type === 'ended?' && reply) ends++; return reply; };
  } 0`);
  const box = `[...document.querySelectorAll('[contenteditable="true"], textarea')].find((el) => el.checkVisibility())`;
  if (!(await tab.eval<boolean>(`Boolean(${box})`))) return 'not seen: no text box';
  await tab.send('Page.bringToFront');
  await tab.eval(`${box}.focus(); 0`);
  await tab.send('Input.insertText', { text: 'In about 60 words: why does the sea have tides?' });
  await sleep(700);
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
  await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
  let own = false;
  const until = Date.now() + 40_000;
  while (Date.now() < until) {
    own ||= await tab.eval<boolean>(`document.querySelector(${JSON.stringify(site.stop)}) !== null`);
    if ((await worker.eval<number>('ends')) > 0) return own ? 'ok' : 'CHANGED: only the reserve noticed the end';
    await sleep(100);
  }
  if (own) return 'CHANGED: the sign was there, but its end was not noticed';
  const answered = await tab.eval<boolean>(`/\\b(moon|gravity)\\b/i.test(document.body.innerText)`);
  return answered ? 'CHANGED: an answer came and nothing was noticed' : 'not seen: no answer came';
}

async function look(browser: Browser, site: Site): Promise<string[]> {
  const tab = await browser.open(`https://${site.host}/`);
  await sleep(6000);
  const robots = await tab.eval<boolean>(
    `Boolean(document.querySelector('[src*="challenges.cloudflare.com"], #challenge-form')) || /just a moment|verify you are human|security verification/i.test(document.title + document.body.innerText.slice(0, 500))`,
  );
  if (robots) return ['not seen: a check for robots'];
  const wanted = names(site);
  const { scripts, found } = await search(tab, Object.values(wanted).flat());
  if (scripts === 0) return ['not seen: the site sent no scripts'];
  const lines = Object.entries(wanted)
    .filter(([, words]) => words.length > 0)
    .map(([what, words]) => {
      const there = words.filter((word) => found.includes(word));
      return `${what}: ${there.length > 0 ? 'in the scripts' : 'not in the scripts'} (${there.length} of ${words.length} names, ${scripts} scripts)`;
    });
  if (OPEN.has(site.host)) lines.push(`a question: ${await ask(browser, site, tab)}`);
  return lines;
}

const only = process.argv.slice(2);
const report: string[] = [];
await Promise.all(
  SITES.filter(({ host }) => only.length === 0 || only.includes(host)).map(async (site) => {
    const profile = newProfile();
    const browser = await launch({ profile });
    try {
      const lines = await look(browser, site).catch((error: unknown) => [`not seen: ${String(error)}`]);
      report.push(`### ${site.name}\n${lines.map((line) => `- ${line}`).join('\n')}`);
    } finally {
      await browser.quit();
      removeProfile(profile);
    }
  }),
);
const text = report.toSorted().join('\n\n');
console.log(text);
const summary = process.env['GITHUB_STEP_SUMMARY'];
if (summary !== undefined) appendFileSync(summary, `${text}\n`);
process.exitCode = text.includes('CHANGED') ? 1 : 0;
