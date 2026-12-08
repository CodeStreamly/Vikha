import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CostChange, GanttCost } from '../../../../design-system/index.d.ts';
import { saveCost } from '../../../src/application/costs.ts';

const fee: GanttCost = {
  id: null, kind: 'fee', title: 'Referral fee', vendor: '', project: 'abe', payments: ['PL-050'], amount: 3762,
  currency: 'USD', billing: 'once', from: '2026-05-01', to: null, seats: null, owner: null, note: '', log: [],
};
const change: CostChange = { action: 'cost.add', by: 'dev-1', comment: 'Payments 2026', summary: 'Добавлено' };

void test('a procurement goes to the store with its change; the kept one comes back', async () => {
  const sent: [GanttCost, CostChange][] = [];
  const saved = await saveCost({ keep: (c, ch) => { sent.push([c, ch]); return Promise.resolve({ ...c, id: 'CO-002' }); } },
    fee, change);
  assert.deepEqual([sent, saved.id], [[[fee, change]], 'CO-002']);
});
