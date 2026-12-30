import { type Host, SITES } from './sites.ts';

// The sites that have changed their pages, as far as this browser has seen. The settings page tells the user, who can
// report it: most of the sites cannot be watched from outside without an account.
// One key for each site, so that chats that end together do not overwrite each other's news.
const key = (host: Host): string => `changed:${host}`;

export async function changedSites(): Promise<Host[]> {
  const hosts = SITES.map(({ host }) => host);
  const saved = await chrome.storage.local.get<Record<string, true>>(hosts.map((host) => key(host)));
  return hosts.filter((host) => key(host) in saved);
}

/** Remembers what the last answer has shown, and forgets it once the site's own sign is seen again. */
export const noteChanged = (host: Host, changed: boolean): Promise<void> =>
  changed ? chrome.storage.local.set({ [key(host)]: true }) : chrome.storage.local.remove(key(host));
