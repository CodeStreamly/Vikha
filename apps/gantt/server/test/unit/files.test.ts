// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The PM's payments file, read once to import it (absent is nothing to import), and the clock of the team's zone.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vitest';
import { JsonPaymentsFile, SystemClock } from '../../src/infrastructure/files.ts';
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

afterEach(() => {
  vi.useRealTimers();
});

test("the system clock says today and the minute in the team's zone", () => {
  vi.useFakeTimers({ now: new Date('2026-12-03T22:30:00Z') });
  const clock = new SystemClock('Europe/Kyiv');
  assert.deepEqual([clock.today(), clock.minute()], ['2026-12-04', '2026-12-04T00:30']);
});
