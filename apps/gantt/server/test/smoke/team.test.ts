// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team file (config.toml): a bad date names its person (the fixture team itself: unit/basics.test.ts).
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { TomlTeamFile } from '../../src/infrastructure/files.ts';

test('a bad away date names the person', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'vikha-team-')), 'c.toml');
  writeFileSync(file, '[[person]]\nname = "Zed"\naccount = "z"\naway = ["soon"]\n');
  assert.throws(() => new TomlTeamFile(file).readNow(), /Zed/u);
});

test('a person is known by their account in the task source, under the key account or the older jira', () => {
  const folder = mkdtempSync(join(tmpdir(), 'vikha-team-'));
  const ids = ['account', 'jira'].map((key) => {
    const file = join(folder, `${key}.toml`);
    writeFileSync(file, `[[person]]\nname = "Zed"\n${key} = "acct-zed"\n`);
    return new TomlTeamFile(file).readNow().members.map((member) => member.id);
  });
  assert.deepEqual(ids, [['acct-zed'], ['acct-zed']]);
});

test('a person without an account is refused', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'vikha-team-')), 'c.toml');
  writeFileSync(file, '[[person]]\nname = "Zed"\n');
  assert.throws(() => new TomlTeamFile(file).readNow(), /account/u);
});
