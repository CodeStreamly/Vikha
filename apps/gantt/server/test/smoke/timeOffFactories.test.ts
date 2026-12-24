// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The factories of `test/timeOff.ts`: their defaults written out, an override that changes only its field, and a store
 * that keeps what it is told at the version it was opened on.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES } from '@vikha/domain';
import { test } from 'vitest';
import {
  FIRST_ID,
  makeDeciding,
  makeKeptTimeOff,
  makeMaking,
  makeSentTimeOff,
  makeTimeOffChange,
  MemoryTimeOff,
} from '../timeOff.ts';

/** Dana's three days of leave. */
const LEAVE = {
  ...{ person: 'dev-1', from: '2026-12-07', to: '2026-12-09' },
  ...{ hours: null, kind: 'leave', note: 'Trip' },
};

test('time off is Dana’s three days of leave, waiting since Thursday, and sent as the same days', () => {
  assert.deepEqual(
    [makeKeptTimeOff(), makeSentTimeOff()],
    [
      { id: FIRST_ID, ...LEAVE, state: 'asked', reason: '', asked: '2026-12-03', by: null, source: null, log: [] },
      { ...LEAVE, reason: '' },
    ],
  );
  assert.deepEqual([makeKeptTimeOff({ note: '' }).note, makeSentTimeOff({ hours: 2 }).hours], ['', 2]);
});

test('Dana changes time off as a member, and Pat decides on it as a manager', () => {
  const change = { action: 'timeOff.ask', by: 'dev-1', comment: '', summary: 'told by the page' };
  assert.deepEqual(makeTimeOffChange('timeOff.ask'), change);
  const [dana, pat] = [makeMaking('timeOff.ask'), makeDeciding('timeOff.approve', { at: '2026-12-04T09:00' })];
  assert.deepEqual([dana.change, dana.access, dana.role], [change, ROLE_TEMPLATES.member, 'member']);
  assert.deepEqual([pat.change.by, pat.access, pat.role], ['pm-1', ROLE_TEMPLATES.manager, 'manager']);
  assert.deepEqual([dana.at, pat.at, [...pat.people]], ['2026-12-03T14:05', '2026-12-04T09:00', ['dev-1', 'pm-1']]);
});

test('the store in memory numbers what it adds and moves only what did not change since it was opened', async () => {
  const store = new MemoryTimeOff();
  const off = makeKeptTimeOff();
  const step = { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' };
  const added = await store.add({ off, step });
  const moved = await store.move({ id: added.id, seen: 1 }, (held) => ({ off: { ...held, note: 'Later' }, step }));
  assert.deepEqual(
    [added, moved],
    [
      { ...off, log: [step] },
      { ...off, note: 'Later', log: [step, step] },
    ],
  );
  assert.deepEqual(await store.all(), [moved]);
  await assert.rejects(
    store.move({ id: added.id, seen: 1 }, () => ({ off, step })),
    /changed/u,
  );
  await assert.rejects(
    store.move({ id: 'none', seen: 0 }, () => ({ off, step })),
    /no time off none/u,
  );
});
