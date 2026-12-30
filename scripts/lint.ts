// oxlint with its type-aware rules run by tsrs-lint, which oxlint only finds through this variable.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const bin = join(import.meta.dirname, '../node_modules/.bin');
const suffix = process.platform === 'win32' ? '.cmd' : '';
const { status } = spawnSync(`"${join(bin, `oxlint${suffix}`)}"`, ['--type-aware', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, OXLINT_TSGOLINT_PATH: join(bin, `tsrs-lint${suffix}`) },
});
process.exit(status ?? 1);
