import { PAGES } from './shared/sites.ts';

const icon = (size: number): string => `icons/${size}.png`;

/** The build writes this to dist/manifest.json. */
export const manifest = (version: string) =>
  ({
    manifest_version: 3,
    name: 'AI Chime',
    version,
    description: '__MSG_description__',
    default_locale: 'en',
    homepage_url: 'https://github.com/makarasty/ai-chime',
    icons: { 16: icon(16), 32: icon(32), 48: icon(48), 128: icon(128) },
    permissions: ['storage', 'offscreen', 'scripting'],
    host_permissions: PAGES,
    minimum_chrome_version: '123',
    browser_specific_settings: {
      gecko: {
        id: 'ai-chime@makarasty',
        strict_min_version: '142.0',
        data_collection_permissions: { required: ['none'] },
      },
    },
    // Chromium takes the first of the two, Firefox the second.
    background: { service_worker: 'background.js', scripts: ['background.js'] },
    action: {
      default_title: 'AI Chime',
      default_popup: 'popup/index.html',
      default_icon: { 16: icon(16), 32: icon(32) },
    },
    options_ui: { page: 'popup/index.html', open_in_tab: true },
    content_scripts: [{ matches: PAGES, js: ['content.js'] }],
  }) as const;
