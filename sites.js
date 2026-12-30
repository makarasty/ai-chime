// Every sign the extension looks for, one entry per site. When a site changes its page, this is the file to fix.
//   stop:   shown only while an answer is being written
//   chat:   the conversation's name in the address, in the first group that matches; without it a move to another
//           conversation while an answer is being written could ring
//   answer: one per answer; the read-aloud button is looked for from the last one down, never in an older answer
//   read:   the site's read-aloud button
//   more:   what to press first when `read` is not on the page yet
// No sign may depend on the page's language. All were read on 2026-12-30: ChatGPT and Gemini `stop` on live answers,
// the rest in the sites' own scripts, except those marked "not seen", which come from other public extensions.
const SITES = [
  {
    host: 'chatgpt.com',
    chat: /\/u?c\/(?!WEB:)([^/?]+)/, // "WEB:..." is a temporary name that changes while the answer is written
    // Signed-out visitors get a lighter page with the first sign; the second is the signed-in page's (not seen).
    stop: '[data-composer-submit][data-stop-generating], [data-testid="stop-button"]',
    answer: '[data-message-role="assistant"], [data-turn="assistant"], [data-message-author-role="assistant"]',
    // Not seen: the signed-out page has no read-aloud.
    read: '[data-testid="voice-play-turn-action-button"]',
    more: '[data-turn="assistant"] button[aria-haspopup="menu"]',
  },
  {
    host: 'claude.ai',
    chat: /\/chat\/([^/?]+)/,
    stop: '[data-testid="chat-input-stop"], [data-testid="assistant-message"][data-is-streaming="true"]',
    answer: '[data-testid="assistant-message"]',
    read: '[data-testid="action-bar-read-aloud"]',
    // Claude draws an answer's buttons only once the pointer has been over them.
    more: '[data-cds="MessageActions"][data-deferred]',
  },
  {
    host: 'gemini.google.com',
    chat: /\/(?:app|gem\/[^/]+)\/([^/?]+)/,
    // Two pages are served at random (seen signed out): the first sign of each pair is the older page's, the second the newer's.
    stop: '.send-button.stop, [data-test-id="stop-button"]',
    answer: 'model-response, [data-test-id="model-response"]',
    // The menu item is not seen: the signed-out menu has no read-aloud.
    read: 'button.tts-button, [data-test-id="tts-button"]',
    more: '[data-test-id="more-menu-button"] button, [data-test-id="model-response"] [aria-haspopup="menu"]',
  },
  {
    host: 'grok.com',
    chat: /\/c\/([^/?]+)|[?&]chat=([^&]+)/,
    stop: '[data-testid="composer-stop"]',
    answer: 'article',
    read: '[role="menuitem"]:has(use[href$="-speaker-waves"])',
    more: '[data-testid="response-footer-actions"] [aria-haspopup="menu"]',
  },
  {
    host: 'chat.deepseek.com',
    chat: /\/s\/([^/?]+)/,
    // The button has no name of its own, so it is known by its square icon. The site has two languages, and these are
    // both labels of the button that stops reading aloud.
    stop: '.ds-button:has(path[d^="M2 4.88C2 3.68"]):not([aria-label="Stop reading"], [aria-label="停止朗读"])',
    answer: '.ds-message',
    read: '[aria-label="Read aloud"], [aria-label="朗读"]',
  },
];
