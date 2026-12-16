// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saving a procurement or a referral fee: the change goes to the store, and the kept procurement or the refusal comes back.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CostChange, GanttCost } from '../../../../design-system/index.d.ts';
import { saveCost } from '../../../src/application/costs.ts';
import { fee as feeCost } from '../../fixtures.ts';

const fee: GanttCost = feeCost({ project: 'abe', payments: ['PL-050'], amount: 3762, from: '2026-05-01' });
const change: CostChange = { action: 'cost.add', by: 'dev-1', comment: 'Payments 2026', summary: 'Added' };

void test('a procurement goes to the store with its change; the kept one comes back', async () => {
  const sent: [GanttCost, CostChange][] = [];
  const saved = await saveCost(
    {
      keep: (c, ch) => {
        sent.push([c, ch]);
        return Promise.resolve({ ...c, kind: 'fee', id: 'CO-002', log: [] });
      },
    },
    fee,
    change,
  );
  assert.deepEqual([sent, saved.id], [[[fee, change]], 'CO-002']);
});
