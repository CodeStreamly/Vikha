// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The updater's adapters on this machine: the upgrade script run with the version, the folder and its variables,
 * each output line said, its exit code read as done, rolled back or failed; and the copy's version read from `.env`.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { endOf, EnvFileVersion, ScriptUpgrade } from '../../src/infrastructure/upgradeScript.ts';
import { folder } from '../serving.ts';

/** A script in a new folder that prints its arguments and a variable, then ends with the code. */
function script(code: number): { readonly path: string; readonly folder: string } {
  const root = folder();
  const path = join(root, 'upgrade.sh');
  writeFileSync(path, `echo "to $1 in $2"\necho "compose $VIKHA_COMPOSE_FILE" >&2\nexit ${String(code)}\n`);
  return { path, folder: root };
}

test('the script runs with the version and the folder, and every line it says is heard', async () => {
  const { path, folder: copy } = script(0);
  const lines: string[] = [];
  const upgrade = new ScriptUpgrade({ shell: 'bash', path, folder: copy, env: { VIKHA_COMPOSE_FILE: 'c.yaml' } });
  assert.equal(await upgrade.run('1.5.0', (line) => lines.push(line)), 'done');
  assert.deepEqual(lines.toSorted(), ['compose c.yaml', `to 1.5.0 in ${copy}`]);
});

test('exit 4 is a roll back, any other failure is failed', async () => {
  const ends: string[] = [];
  for (const code of [4, 1]) {
    const { path, folder: copy } = script(code);
    ends.push(await new ScriptUpgrade({ shell: 'bash', path, folder: copy, env: {} }).run('1.5.0', () => 0));
  }
  assert.deepEqual(ends, ['rolledBack', 'failed']);
  assert.deepEqual([endOf(0), endOf(4), endOf(2), endOf(null)], ['done', 'rolledBack', 'failed', 'failed']);
});

test('a shell that is not there rejects', async () => {
  const upgrade = new ScriptUpgrade({ shell: 'no-such-shell-here', path: 'x', folder: folder(), env: {} });
  await assert.rejects(
    upgrade.run('1.5.0', () => 0),
    /ENOENT/u,
  );
});

test("the copy's version is the last VIKHA_VERSION of its .env, quotes taken off", async () => {
  const copy = folder();
  writeFileSync(
    join(copy, '.env'),
    'VIKHA_PORT=63300\nVIKHA_VERSION=0.4.0\n  VIKHA_VERSION="0.5.0"\nJIRA_PROJECT=ACME\n',
  );
  assert.equal(await new EnvFileVersion(copy).read(), '0.5.0');
});

test('a .env without a version, or no .env at all, rejects', async () => {
  const copy = folder();
  writeFileSync(join(copy, '.env'), 'VIKHA_PORT=63300\n');
  await assert.rejects(new EnvFileVersion(copy).read(), /names no VIKHA_VERSION/u);
  await assert.rejects(new EnvFileVersion(folder()).read(), /ENOENT/u);
});
