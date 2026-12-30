// A real Chromium with the built extension in it, driven over its debugging protocol. Not Playwright: that one tells
// every page that it is visible and focused, and this extension is about pages that are not.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const ANSWER_MS = 15_000; // a test that hangs says where

/** Tries again until it gets something, or says what never came. */
async function eventually<T>(what: string, look: () => Promise<T | undefined> | T | undefined): Promise<T> {
  const until = Date.now() + ANSWER_MS;
  while (Date.now() < until) {
    const found = await look();
    if (found !== undefined) return found;
    await sleep(50);
  }
  throw new Error(`waited in vain: ${what}`);
}

type Params = Record<string, unknown>;
interface Target {
  targetId: string;
  type: string;
  url: string;
}
interface Message {
  id?: number;
  sessionId?: string;
  method?: string;
  params?: Params;
  result?: unknown;
  error?: { message: string };
}

/** One page or worker. */
export interface Tab {
  send: <T = unknown>(method: string, params?: Params) => Promise<T>;
  /** Runs code there and brings back its value. */
  eval: <T = unknown>(code: string) => Promise<T>;
}

export interface Browser {
  /** Every uncaught error in any page or worker. */
  errors: string[];
  /** The extension's id. */
  id: string;
  open: (url: string, setup?: (tab: Tab) => Promise<unknown>) => Promise<Tab>;
  attach: (match: (target: Target) => boolean) => Promise<Tab>;
  /** The background script, once it answers. */
  worker: () => Promise<Tab>;
  quit: () => Promise<void>;
}

/** A folder for a browser profile, inside the project's git-ignored one. */
export function newProfile(): string {
  mkdirSync(join(root, 'tmp'), { recursive: true });
  return mkdtempSync(join(root, 'tmp', 'profile-'));
}
export const removeProfile = (profile: string): void => {
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
};

export interface Options {
  profile: string;
  /** Answers the pages' own requests: the body of the page at this address, or undefined for a 404. */
  serve?: (url: string) => string | undefined;
  args?: string[];
  /** In a real window, for the live sites. */
  window?: boolean;
}

const go = (tab: Tab, url: string): Promise<{ loaderId: string; errorText?: string }> =>
  tab.send('Page.navigate', { url });

export async function launch({ profile, serve, args = [], window = false }: Options): Promise<Browser> {
  const exe = process.env['CHROMIUM_PATH'] ?? process.env['AGENT_BROWSER_EXECUTABLE_PATH'];
  if (exe === undefined) throw new Error('Set CHROMIUM_PATH to a Chromium that still accepts --load-extension');
  const extension = join(root, 'dist');
  const proc = spawn(
    exe,
    [
      ...(window ? [] : ['--headless=new']),
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      `--load-extension=${extension}`,
      `--disable-extensions-except=${extension}`,
      '--disable-features=DisableLoadExtensionCommandLineSwitch',
      ...args,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const exited = new Promise((resolve) => {
    proc.once('exit', resolve);
  });
  let log = '';
  const address = await new Promise<string>((resolve, reject) => {
    setTimeout(() => {
      reject(new Error(`the browser gave no address: ${log}`));
    }, ANSWER_MS).unref();
    proc.stderr.on('data', (data: Buffer) => {
      log += data.toString();
      const found = /DevTools listening on (?<url>ws:\S+)/u.exec(log)?.groups?.['url'];
      if (found !== undefined) resolve(found);
    });
    proc.once('exit', () => {
      reject(new Error(`the browser did not start: ${log}`));
    });
  });

  const ws = new WebSocket(address);
  await new Promise((resolve) => {
    ws.addEventListener('open', resolve, { once: true });
  });
  const waiting = new Map<number, (message: Message) => void>();
  const loads = new Set<string>(); // the documents that have loaded
  const errors: string[] = [];
  let lastId = 0;

  function send<T = unknown>(method: string, params: Params = {}, sessionId?: string): Promise<T> {
    return new Promise((resolve, reject) => {
      lastId += 1;
      const late = setTimeout(() => {
        reject(new Error(`${method} ${JSON.stringify(params).slice(0, 200)}: no answer`));
      }, ANSWER_MS);
      waiting.set(lastId, ({ result, error }) => {
        clearTimeout(late);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result as T);
      });
      ws.send(JSON.stringify({ id: lastId, method, params, sessionId }));
    });
  }

  function onEvent({ method, params, sessionId }: Message): void {
    if (method === 'Runtime.exceptionThrown') {
      const { exceptionDetails } = params as {
        exceptionDetails: { text: string; exception?: { description?: string } };
      };
      errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    if (method === 'Page.lifecycleEvent') {
      const { name, loaderId } = params as { name: string; loaderId: string };
      if (name === 'load') loads.add(loaderId);
    }
    if (method === 'Fetch.requestPaused') {
      const { requestId, request } = params as { requestId: string; request: { url: string } };
      const body = serve?.(request.url);
      send(
        'Fetch.fulfillRequest',
        {
          requestId,
          responseCode: body === undefined ? 404 : 200,
          responseHeaders: [{ name: 'content-type', value: 'text/html' }],
          body: Buffer.from(body ?? '').toString('base64'),
        },
        sessionId,
      ).catch(() => {}); // the tab was closed meanwhile
    }
  }
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(String(data)) as Message;
    if (message.id === undefined) {
      onEvent(message);
      return;
    }
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });

  async function connect(targetId: string): Promise<Tab> {
    const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    const tab: Tab = {
      send: (method, params) => send(method, params, sessionId),
      async eval<T>(expression: string) {
        const { result, exceptionDetails } = await send<{
          result: { value: T };
          exceptionDetails?: { text: string; exception?: { description?: string } };
        }>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
    };
    await tab.send('Runtime.enable');
    return tab;
  }

  async function attach(match: (target: Target) => boolean): Promise<Tab> {
    const target = await eventually(`a page or worker like ${String(match)}`, async () =>
      (await send<{ targetInfos: Target[] }>('Target.getTargets')).targetInfos.find(match),
    );
    return connect(target.targetId);
  }

  async function open(url: string, setup?: (tab: Tab) => Promise<unknown>): Promise<Tab> {
    const { targetId } = await send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
    const tab = await connect(targetId);
    if (serve) await tab.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
    await tab.send('Page.enable');
    await tab.send('Page.setLifecycleEventsEnabled', { enabled: true });
    await setup?.(tab);
    // The blank page the tab starts with has a load event too, so ours is known by its name.
    // On a busy machine the tab's own blank page can still be on its way, and coming, it cancels ours.
    const { loaderId, errorText } = await eventually(`a way to ${url}`, async () => {
      const went = await go(tab, url);
      return went.errorText === 'net::ERR_ABORTED' ? undefined : went;
    });
    if (errorText !== undefined) throw new Error(`${url}: ${errorText}`);
    await eventually(`${url} loaded`, () => loads.has(loaderId) || undefined);
    await sleep(200); // the content script starts right after
    return tab;
  }

  // Chrome has built-in extensions whose script is named background.js too, so ours is asked for its name.
  const worker = (): Promise<Tab> =>
    eventually('the background script', async () => {
      const { targetInfos } = await send<{ targetInfos: Target[] }>('Target.getTargets');
      let ours: Tab | undefined;
      for (const { type, url, targetId } of targetInfos) {
        if (type !== 'service_worker' || !url.endsWith('/background.js')) continue;
        const tab = await connect(targetId);
        const name = await tab.eval<string | null>(
          'globalThis.chrome?.storage ? chrome.runtime.getManifest().name : null',
        );
        if (name === 'AI Chime') ours = tab;
      }
      return ours;
    });

  // Helium's own ad blocker reloads every tab once its lists are in, some two seconds after a first start.
  const { targetInfos } = await send<{ targetInfos: Target[] }>('Target.getTargets');
  if (targetInfos.some(({ type }) => type === 'background_page')) await sleep(4000);

  return {
    errors,
    id: await (await worker()).eval<string>('chrome.runtime.id'),
    open,
    attach,
    worker,
    async quit() {
      await Promise.race([send('Browser.close').catch(() => {}), exited]);
      await exited;
    },
  };
}
