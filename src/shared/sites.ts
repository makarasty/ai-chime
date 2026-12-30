export type Host = 'chatgpt.com' | 'claude.ai' | 'gemini.google.com' | 'grok.com' | 'chat.deepseek.com';

/** Every sign the extension looks for on one site. When a site changes its page, this is the file to fix. */
export interface Site {
  host: Host;
  name: string;
  /**
   * The conversation's name in the address, in the first group that matches; without it a move to another conversation
   * while an answer is being written could ring.
   */
  chat: RegExp;
  /** Shown only while an answer is being written. */
  stop: string;
  /** One per answer; the read-aloud button is looked for from the last one down, never in an older answer. */
  answer: string;
  /** The site's read-aloud button. */
  read: string;
  /** What to press first when `read` is not on the page yet. */
  more?: string;
}

// No sign may depend on the page's language. All were seen on live answers on 2026-12-30, except Claude's, read in the
// site's own scripts, and those marked "not seen", which come from other public extensions.
export const SITES: Site[] = [
  {
    host: 'chatgpt.com',
    name: 'ChatGPT',
    // "WEB:..." and "local-..." are temporary names that change while the answer is written.
    chat: /\/u?c\/(?!WEB:|local-)([^/?]+)/u,
    // Signed-in visitors get the page with the first sign of each pair, a button known by its square; signed-out ones a
    // lighter page with the second. The third is of an older page (not seen).
    stop: '[data-composer-primary-action]:has(path[d^="M4.5 5.75C4.5 5.05964"]), [data-composer-submit][data-stop-generating], [data-testid="stop-button"]',
    answer:
      '[data-turn-key], [data-message-role="assistant"], [data-turn="assistant"], [data-message-author-role="assistant"]',
    // The signed-out page has no read-aloud.
    read: '.turn-action-controls button:has(path[d^="M9.75122 4.09203"]), [data-testid="voice-play-turn-action-button"]',
    more: '[data-turn="assistant"] button[aria-haspopup="menu"]',
  },
  {
    host: 'claude.ai',
    name: 'Claude',
    chat: /\/chat\/([^/?]+)/u,
    stop: '[data-testid="chat-input-stop"], [data-testid="assistant-message"][data-is-streaming="true"]',
    answer: '[data-testid="assistant-message"]',
    read: '[data-testid="action-bar-read-aloud"]',
    // Claude draws an answer's buttons only once the pointer has been over them.
    more: '[data-cds="MessageActions"][data-deferred]',
  },
  {
    host: 'gemini.google.com',
    name: 'Gemini',
    chat: /\/(?:app|gem\/[^/]+)\/([^/?]+)/u,
    // Two pages are served at random (seen signed out): the first sign of each pair is the older page's, the second the newer's.
    stop: '.send-button.stop, [data-test-id="stop-button"]',
    answer: 'model-response, [data-test-id="model-response"]',
    // The signed-out menu has no read-aloud.
    read: 'button.tts-button, [data-test-id="tts-button"]',
    more: '[data-test-id="more-menu-button"] button, [data-test-id="model-response"] [aria-haspopup="menu"]',
  },
  {
    host: 'grok.com',
    name: 'Grok',
    chat: /\/c\/([^/?]+)|[?&]chat=([^&]+)/u,
    stop: '[data-testid="composer-stop"]',
    answer: '[data-testid="assistant-message"]',
    read: '[role="menuitem"]:has(use[href$="-speaker-waves"])',
    more: '[data-testid="response-footer-actions"] [aria-haspopup="menu"]',
  },
  {
    host: 'chat.deepseek.com',
    name: 'DeepSeek',
    chat: /\/s\/([^/?]+)/u,
    // The button has no name of its own, so it is known by its square icon. The site has two languages, and these are
    // both labels of the button that stops reading aloud.
    stop: '.ds-button:has(path[d^="M2 4.88C2 3.68"]):not([aria-label="Stop reading"], [aria-label="停止朗读"])',
    answer: '.ds-message',
    read: '[aria-label="Read aloud"], [aria-label="朗读"]',
  },
];

const labelled = (...starts: string[]): string =>
  starts.map((start) => `:is(button, [role="button"])[aria-label^="${start}" i]`).join(', ');

/**
 * What such things tend to be called anywhere, for a site that has changed its page (see content/guess.ts). Labels
 * depend on the language, so the commonest are here.
 */
export const ANY = {
  stop: `:is(button, [role="button"])[data-testid*="stop" i], ${labelled('stop', 'стоп', 'останов', 'зупин', 'arrêter', 'detener', 'parar', 'interromp', '停止', '중지')}`,
  answer:
    '[data-message-author-role="assistant"], [data-role="assistant"], [data-testid*="assistant-message" i], [data-testid*="assistant-turn" i]',
  read: `[data-testid*="read-aloud" i], [data-testid*="tts-" i], [aria-label^="read aloud" i], [aria-label^="прочитать вслух" i], [aria-label^="прочитати вголос" i]`,
};

/** The pages the extension runs on, as the manifest writes them. */
export const PAGES = SITES.map(({ host }) => `https://${host}/*`);
