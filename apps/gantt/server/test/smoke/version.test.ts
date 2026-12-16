// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The product's version: version.txt holds the SemVer release-please keeps, and the server reads it from there.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'vitest';
import { z } from 'zod';
import { foundUp, productVersion } from '../../src/infrastructure/files.ts';
import { VERSION_FILE } from '../../src/wiring.ts';

/** The repository's root (or the copy of it the mutation sandbox sits in). */
const ROOT = dirname(foundUp('.release-please-manifest.json', import.meta.dirname));

/** A version.txt holding this text. */
function versionFile(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'vikha-version-')), 'version.txt');
  writeFileSync(file, text);
  return file;
}

test('the server reads the repository version release-please keeps', () => {
  const manifest = z
    .record(z.string(), z.string())
    .parse(JSON.parse(readFileSync(join(ROOT, '.release-please-manifest.json'), 'utf8')));
  assert.equal(VERSION_FILE, join(ROOT, 'version.txt'));
  assert.equal(productVersion(VERSION_FILE), manifest['.']);
});

test.each(['0.4.0\n', '1.0.0-rc.1', '0.4.0+3f2a9c1'])('a SemVer version is read: %j', (text) => {
  assert.equal(productVersion(versionFile(text)), text.trim());
});

test('a file found in no folder up to the root is named', () => {
  assert.throws(() => foundUp('vikha-nowhere.txt', tmpdir()), /no vikha-nowhere\.txt in /u);
});

test.each(['', 'v0.4.0', '0.4', 'latest'])('a file without a SemVer version is refused: %j', (text) => {
  assert.throws(() => productVersion(versionFile(text)), /holds no SemVer version/u);
});
