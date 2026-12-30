import { deepEqual, equal, ok } from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import en from '../../public/_locales/en/messages.json' with { type: 'json' };
import ru from '../../public/_locales/ru/messages.json' with { type: 'json' };
import { manifest } from '../../src/manifest.ts';
import { type Choice, choiceFor, DEFAULTS } from '../../src/shared/settings.ts';
import { SITES } from '../../src/shared/sites.ts';
import { SOUND_NAMES } from '../../src/shared/sounds.ts';

const root = join(import.meta.dirname, '../..');

test('both languages have the same texts, every sound has a name and every text on the page exists', () => {
  deepEqual(Object.keys(ru), Object.keys(en));
  const html = readFileSync(join(root, 'src/popup/index.html'), 'utf8');
  const used = [...html.matchAll(/data-text="(?<key>[^"]+)"/gu)].map(({ groups }) => groups?.['key'] ?? '');
  ok(used.length > 0);
  for (const key of [...used, ...SOUND_NAMES, 'description']) ok(key in en, key);
});

test('the manifest names only files the build makes', () => {
  const { icons, background, action, content_scripts: scripts } = manifest('1.0.0');
  const files = [
    ...Object.values(icons),
    background.service_worker,
    action.default_popup,
    ...scripts.flatMap(({ js }) => js),
  ];
  for (const file of files) ok(existsSync(join(root, 'dist', file)), file);
});

test.each([
  ['chatgpt.com', '/c/68f0-ab', '68f0-ab'],
  ['chatgpt.com', '/g/g-p-1/c/68f0-ab?x=1', '68f0-ab'],
  ['chatgpt.com', '/uc/anon-1', 'anon-1'],
  ['chatgpt.com', '/c/WEB:temporary', undefined],
  ['chatgpt.com', '/c/local-chat-1', undefined],
  ['chatgpt.com', '/', undefined],
  ['claude.ai', '/chat/1b2c', '1b2c'],
  ['claude.ai', '/new', undefined],
  ['gemini.google.com', '/app/abc123', 'abc123'],
  ['gemini.google.com', '/u/1/gem/coach/abc123', 'abc123'],
  ['gemini.google.com', '/app', undefined],
  ['grok.com', '/c/77-aa?rid=1', '77-aa'],
  ['grok.com', '/project/5?chat=77-aa', '77-aa'],
  ['grok.com', '/', undefined],
  ['chat.deepseek.com', '/a/chat/s/9f', '9f'],
  ['chat.deepseek.com', '/', undefined],
])('on %s the address %s is the conversation %s', (host, path, name) => {
  const site = SITES.find((s) => s.host === host);
  equal(site?.chat.exec(path)?.slice(1).find(Boolean), name);
});

const FILE = { name: 'mine.mp3', url: 'data:,' };
test.each<[string, { common?: Record<string, unknown>; own?: Choice }, string]>([
  ['the common sound', { common: { sound: 'bowl' } }, 'bowl'],
  ['its own sound', { common: { sound: 'bowl' }, own: { sound: 'harp', file: null } }, 'harp'],
  ['its own file', { own: { sound: 'file', file: FILE } }, 'file'],
  [
    'the common one when its own file is gone',
    { common: { sound: 'bowl' }, own: { sound: 'file', file: null } },
    'bowl',
  ],
  ['the first one when the common file is gone', { common: { sound: 'file' } }, 'kalimba'],
  ['the first one when this version has no such sound', { common: { sound: 'ding' } }, 'kalimba'],
])('a site rings with %s', (_what, { common, own }, sound) => {
  const sites = own ? { 'claude.ai': own } : {};
  equal(choiceFor({ ...DEFAULTS, ...common, sites }, 'claude.ai').sound, sound);
});
