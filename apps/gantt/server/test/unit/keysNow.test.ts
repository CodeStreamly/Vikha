// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What is kept of a task by a key it had is read by the key it has now (#816, AC3). */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { keysNow, marksNow, problemIdNow, problemKeptNow, type MarkSaid } from '../../src/domain/keysNow.ts';
import { makeDismissed } from '../decisions.ts';

/** The first two tasks numbered anew; the third key, once the second task's, is another task's now. */
const makeNow = (): ReturnType<typeof keysNow> =>
  keysNow([{ key: 'VH-3' }, { key: 'HB-1', formerKeys: ['VH-1'] }, { key: 'HB-2', formerKeys: ['VH-2', 'VH-3'] }]);

/** The word on a mark of the task. */
const makeSaid = (item: string, isOn = true, mark: MarkSaid['mark'] = 'shared'): MarkSaid => ({ item, mark, isOn });

test('AC3: a former key is of the task that had it, a present one of the task that has it, and any other itself', () => {
  const now = makeNow();
  assert.deepEqual(['VH-1', 'VH-2', 'VH-3', 'HB-1', 'AC-9'].map(now), ['HB-1', 'HB-2', 'VH-3', 'HB-1', 'AC-9']);
});

test('AC3: a problem said not to be one is still about its task, and the tasks its facts name', () => {
  const now = makeNow();
  const blocked = { id: 'beforeBlocker:VH-1:VH-2', rule: 'beforeBlocker', facts: 'blocker=VH-2;start=2026-12-01' };
  const open = { id: 'epicDoneOpen:VH-1', rule: 'epicDoneOpen', facts: 'keys=AC-1, VH-2;n=2' };
  const kept = [blocked, open].map((one) => problemKeptNow(makeDismissed(one), now));
  assert.deepEqual(
    kept.map(({ id, facts }) => [id, facts]),
    [
      ['beforeBlocker:HB-1:HB-2', 'blocker=HB-2;start=2026-12-01'],
      ['epicDoneOpen:HB-1', 'keys=AC-1, HB-2;n=2'],
    ],
  );
  assert.deepEqual(problemKeptNow(makeDismissed({ facts: '' }), now), makeDismissed({ facts: '' }));
});

test('AC3: the tasks a problem names stand in the order the plan has them by the keys they have now', () => {
  const keys = keysNow([
    { key: 'AB-1', formerKeys: ['ZED-1'] },
    { key: 'AB-2', formerKeys: ['HS-9'] },
    { key: 'AB-10', formerKeys: ['HS-1'] },
  ]);
  const facts = 'keys=HS-1, HS-9, ZED-1;ms=Tests, Docs;n=3';
  const open = makeDismissed({ id: 'epicDoneOpen:MS-1', rule: 'epicDoneOpen', facts });
  assert.equal(problemKeptNow(open, keys).facts, 'keys=AB-1, AB-2, AB-10;ms=Tests, Docs;n=3');
});

test('AC3: a problem about money names its payment, never a task called alike', () => {
  const now = makeNow();
  const owed = makeDismissed({ id: 'payOverdue:VH-1', rule: 'payOverdue', facts: 'due=VH-1' });
  assert.deepEqual([problemKeptNow(owed, now), problemIdNow('payOverdue:VH-1', now)], [owed, 'payOverdue:VH-1']);
});

test('AC3: a mark is on the task it was set on, and the last word said of it by any of its keys counts', () => {
  const now = makeNow();
  assert.deepEqual(marksNow([makeSaid('VH-1'), makeSaid('HB-1', true, 'noDate')], now), {
    'HB-1': { shared: true, noDate: true },
  });
  assert.deepEqual(marksNow([makeSaid('VH-1'), makeSaid('HB-1', false)], now), {});
  assert.deepEqual(marksNow([makeSaid('HB-1', false), makeSaid('VH-1')], now), { 'HB-1': { shared: true } });
});
