// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The folder a run of the tests makes its files in, taken away with the run. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vitest';
import config from '../../vitest.config.ts';
import ownFolder from '../ownFolder.ts';

/** The machine's temporary folder, as each test finds it. */
let machine = '';

beforeEach(() => {
  machine = mkdtempSync(join(tmpdir(), 'vikha-machine-'));
  vi.stubEnv('TMPDIR', machine);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(machine, { recursive: true, force: true });
});

test('AC1: what the tests make in the temporary folder goes with the run that made it', () => {
  const end = ownFolder();
  const made = mkdtempSync(join(tmpdir(), 'vikha-http-'));
  writeFileSync(join(made, 'kept.txt'), 'a file of a test');

  end();

  assert.equal(existsSync(made), false);
  assert.deepEqual(readdirSync(join(machine, 'vikha-tests')), []);
  assert.equal(tmpdir(), machine);
});

test('two runs at once do not take away the files of each other', () => {
  const first = ownFolder();
  const made = mkdtempSync(join(tmpdir(), 'vikha-http-'));
  vi.stubEnv('TMPDIR', machine);

  ownFolder()();

  assert.equal(existsSync(made), true);
  first();
});

test('a run clears what a run stopped more than a day ago left, and nothing younger', () => {
  const runs = join(machine, 'vikha-tests');
  const stopped = join(runs, 'run-stopped');
  mkdirSync(stopped, { recursive: true });
  mkdirSync(join(runs, 'run-young'));
  const dayAndHourAgo = Date.now() / 1000 - 25 * 3600;
  utimesSync(stopped, dayAndHourAgo, dayAndHourAgo);

  ownFolder()();

  assert.deepEqual(readdirSync(runs), ['run-young']);
});

test('AC2: every run of the tests begins in a folder of its own', () => {
  assert.deepEqual(config.test?.globalSetup, [join(import.meta.dirname, '..', 'ownFolder.ts')]);
});
