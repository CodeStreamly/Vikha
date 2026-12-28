// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `test/decisions.ts`: their defaults written out, an override that changes only its field, and a store
 * that keeps what it is told.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeCheckDecision, makeDecisionChange, makeDismissed, MemoryDecisions } from '../decisions.ts';

/** Who decided, when and why, in each default. */
const SAID = { by: 'pm-1', at: '2026-12-03T14:05', comment: 'agreed with the client' };

test('a check is the site’s missing charter switched off, and a problem its late milestone', () => {
  const about = { id: 'overdue:AC-1', rule: 'overdue', project: 'site', facts: 'due=2026-12-01;status=In Progress' };
  assert.deepEqual(
    [makeCheckDecision(), makeDismissed()],
    [
      { rule: 'charterMissing', project: 'site', on: false, ...SAID },
      { ...about, returned: false, ...SAID },
    ],
  );
  assert.deepEqual([makeCheckDecision({ on: true }).on, makeDismissed({ id: 'x' }).id], [true, 'x']);
});

test('a change is pm-1’s with its reason', () => {
  assert.deepEqual(makeDecisionChange('check.off', { comment: '' }), {
    ...{ action: 'check.off', by: 'pm-1', comment: '', summary: 'told by the page' },
  });
});

test('the store in memory starts with what it is given and adds what it is told', async () => {
  const store = new MemoryDecisions({
    checks: [makeCheckDecision()],
    marks: [{ item: 'AC-1', mark: 'shared', isOn: true }],
  });
  const entry = { ...makeDecisionChange('check.on' as const), at: SAID.at };
  await store.keepCheck({ rule: 'overdue', project: null, entry });
  await store.keepMark({ item: 'AC-1', mark: 'noDate', isOn: true, entry: { ...entry, action: 'item.mark' } });
  const { checks, dismissed, marks } = await store.all();
  assert.deepEqual(
    [checks, dismissed, marks, store.told.length],
    [
      [makeCheckDecision(), makeCheckDecision({ rule: 'overdue', project: null, on: true })],
      [],
      [
        { item: 'AC-1', mark: 'shared', isOn: true },
        { item: 'AC-1', mark: 'noDate', isOn: true },
      ],
      2,
    ],
  );
});
