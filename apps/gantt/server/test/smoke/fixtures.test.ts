// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The test data itself is sound: every fixture passes the boundary the real data passes, so a broken fixture fails
 * here first and not in some unrelated test.
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'vitest';
import { FIXTURES, paymentsDoc, rawItems, team } from '../support.ts';

test('every fixture file is used', () => {
  assert.deepEqual(readdirSync(FIXTURES).sort(), ['config.toml', 'jira_items.json', 'payments.json']);
});

test('the Jira items validate and are of one invented project', () => {
  const prefixes = new Set(rawItems().map((item) => item.key.split('-')[0]));
  assert.deepEqual([...prefixes], ['AC']);
});

test('the team and the payments validate', () => {
  assert.deepEqual([team().members.length > 0, (paymentsDoc().payments?.length ?? 0) > 0], [true, true]);
});
