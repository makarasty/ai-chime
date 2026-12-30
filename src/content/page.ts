import type { Site } from '../shared/sites.ts';

/** What the extension sees on a chat's page. */
export interface Page {
  site: Site;
  visible: (selector: string) => HTMLElement[];
  writing: () => boolean;
  answers: () => Element[];
  /** A new conversation has no name until its first answer starts. */
  chatId: () => string | undefined;
}

const visible = (selector: string): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.checkVisibility());

export function readPage(site: Site): Page {
  // Asked at every change of the page, hundreds of times an answer. The sign seen last is mostly still there, and looking
  // at it alone is hundreds of times cheaper (0.6 us against 0.4 ms) than searching a long chat for it again.
  let sign: HTMLElement | undefined;
  const writing = (): boolean => {
    const stays = sign?.isConnected === true && sign.matches(site.stop) && sign.checkVisibility();
    if (!stays) [sign] = visible(site.stop);
    return sign !== undefined;
  };
  return {
    site,
    visible,
    writing,
    answers: () => [...document.querySelectorAll(site.answer)],
    chatId: () =>
      site.chat
        .exec(location.pathname + location.search)
        ?.slice(1)
        .find(Boolean),
  };
}
