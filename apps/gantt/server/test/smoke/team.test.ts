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
  writeFileSync(file, '[[person]]\nname = "Zed"\njira = "z"\naway = ["soon"]\n');
  assert.throws(() => new TomlTeamFile(file).readNow(), /Zed/u);
});
