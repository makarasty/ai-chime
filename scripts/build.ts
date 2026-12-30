// Builds the extension into dist/: the two pages, and the background and content scripts as one plain file each,
// because a content script cannot import. Not minified: anyone, and the stores' reviewers, can read what runs.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, type InlineConfig } from 'vite';
import project from '../package.json' with { type: 'json' };
import { manifest } from '../src/manifest.ts';

const root = join(import.meta.dirname, '..');
const outDir = join(root, 'dist');
const common: InlineConfig = { configFile: false, root: join(root, 'src'), base: './', logLevel: 'warn' };
const target = ['chrome123', 'firefox142'];

await build({
  ...common,
  publicDir: join(root, 'public'),
  build: {
    outDir,
    target,
    emptyOutDir: true,
    minify: false,
    modulePreload: false,
    rolldownOptions: { input: ['popup', 'offscreen'].map((page) => join(root, 'src', page, 'index.html')) },
  },
});
for (const name of ['background', 'content']) {
  await build({
    ...common,
    publicDir: false,
    build: {
      outDir,
      target,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: join(root, 'src', name, 'index.ts'),
        formats: ['iife'],
        name: 'aiChimeScript',
        fileName: () => `${name}.js`,
      },
    },
  });
}

writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest(project.version), null, 2)}\n`);
