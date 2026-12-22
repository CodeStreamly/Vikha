// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The PM's payments file, read once to import it, and the team file (absent is none; there but not readable is an
 * error), and the clock of the team's zone.
 */
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vitest';
import { JsonPaymentsFile, SystemClock, TomlTeamFile } from '../../src/infrastructure/files.ts';
import { FIXTURES } from '../support.ts';

test('a payments file that is not there is nothing to import', async () => {
  const missing = join(mkdtempSync(join(tmpdir(), 'vikha-payments-')), 'payments.json');
  assert.equal(await new JsonPaymentsFile(missing).read(), null);
});

test('a payments file is read with its planning rates and its payments', async () => {
  const doc = await new JsonPaymentsFile(join(FIXTURES, 'payments.json')).read();
  assert.deepEqual(doc?.settings, { rates_to_usd: { USD: 1, EUR: 1.2 }, paid_when_received_share: 0.95 });
  assert.equal(doc.payments?.[0]?.id, 'PL-1');
});

/** A copy of the fixture in a folder this user may not open, as another user's folder is; opened again after it. */
async function whileClosed(name: string, read: (path: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'vikha-closed-'));
  copyFileSync(join(FIXTURES, name), join(folder, name));
  chmodSync(folder, 0o000);
  try {
    await read(join(folder, name));
  } finally {
    chmodSync(folder, 0o700);
  }
}

test('a team file that is not there is none', () => {
  const missing = join(mkdtempSync(join(tmpdir(), 'vikha-team-')), 'config.toml');
  assert.equal(new TomlTeamFile(missing).documentOrNull(), null);
});

test('a team file that is there but cannot be read is an error, not an absent one', async () => {
  await whileClosed('config.toml', (path) => {
    assert.throws(() => new TomlTeamFile(path).documentOrNull(), { code: 'EACCES', path });
    return Promise.resolve();
  });
});

test('a payments file that is there but cannot be read is an error, not nothing to import', async () => {
  await whileClosed('payments.json', async (path) => {
    await assert.rejects(new JsonPaymentsFile(path).read(), { code: 'EACCES', path });
  });
});

afterEach(() => {
  vi.useRealTimers();
});

test("the system clock says today and the minute in the team's zone", () => {
  vi.useFakeTimers({ now: new Date('2026-12-03T22:30:00Z') });
  const clock = new SystemClock('Europe/Kyiv');
  assert.deepEqual([clock.today(), clock.minute()], ['2026-12-04', '2026-12-04T00:30']);
});
