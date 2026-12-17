// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the author takes support: the one record «About Vikha» shows.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUPPORT } from '../../../src/domain/support.ts';

void test('support is USDT on TRC20 to the author wallet', () => {
  assert.deepEqual(SUPPORT, { coin: 'USDT', network: 'TRC20', address: 'TEU49Mb6DJFEyn7gmUHg25k1zEJonwyQV3' });
});
