// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Time off saved over HTTP (#423), as its window hands it back: only what a person enters is posted, over the history it
 * was opened with, answered as kept, and a refusal back with the server's reason.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeptTimeOff } from '@vikha/domain';
import { ConflictError } from '../../src/application/ports.ts';
import type { SavedTimeOff, WindowTimeOffChange } from '../../src/application/timeOff.ts';
import { httpTimeOff } from '../../src/infrastructure/httpTimeOff.ts';
import { fakeServer } from '../fixtures.ts';

/** What Dana enters of three days of leave. */
const ENTERED: Pick<KeptTimeOff, 'person' | 'from' | 'to' | 'hours' | 'kind' | 'note' | 'reason'> = {
  ...{ person: 'dev-1', from: '2026-12-07', to: '2026-12-09' },
  ...{ hours: null, kind: 'leave', note: 'Trip', reason: '' },
};

/** The leave as kept, waiting since 3 Dec 2026, with one line of its history. */
function makeKept(over: Partial<KeptTimeOff> = {}): KeptTimeOff {
  const asked = { at: '2026-12-03T14:05', by: 'dev-1', action: 'timeOff.ask', summary: 's', comment: '' } as const;
  return {
    ...ENTERED,
    id: 'off-1',
    state: 'asked',
    asked: '2026-12-03',
    by: null,
    source: null,
    log: [asked],
    ...over,
  };
}

/** The change the window sends. */
function makeWindowChange(action: WindowTimeOffChange['action']): WindowTimeOffChange {
  return { action, by: 'dev-1', comment: '', summary: 's', seen: null };
}

void test('AC1: what a person asks for is posted as they entered it, and comes back as kept', async () => {
  const server = fakeServer(200, { timeOff: makeKept() });
  const change = makeWindowChange('timeOff.ask');
  const { id: _id, ...window } = makeKept({ log: [] });
  assert.deepEqual(await httpTimeOff(server.fetchFn).save(window, change), makeKept());
  assert.deepEqual(server.calls, [`POST /api/time-off ${JSON.stringify({ id: null, seen: 0, off: ENTERED, change })}`]);
});

void test('AC3: a decision is posted by the time off’s id, over the history it was opened with', async () => {
  const server = fakeServer(200, { timeOff: makeKept({ state: 'approved' }) });
  const change = makeWindowChange('timeOff.approve');
  const saved = await httpTimeOff(server.fetchFn).save(makeKept(), change);
  assert.equal(saved.state, 'approved');
  assert.deepEqual(server.calls, [
    `POST /api/time-off ${JSON.stringify({ id: 'off-1', seen: 1, off: ENTERED, change })}`,
  ]);
});

void test('days with nothing said of them are posted as whole days of another kind', async () => {
  const server = fakeServer(200, { timeOff: makeKept() });
  const { person, from, to } = ENTERED;
  const change = makeWindowChange('timeOff.add');
  await httpTimeOff(server.fetchFn).save({ person, from, to }, change);
  const off = { ...ENTERED, kind: 'other', note: '' };
  assert.deepEqual(server.calls, [`POST /api/time-off ${JSON.stringify({ id: null, seen: 0, off, change })}`]);
});

void test('AC7: a refusal is said with the server’s reason, one over a newer history as a conflict', async () => {
  const refused = (status: number, error: string): Promise<SavedTimeOff> =>
    httpTimeOff(fakeServer(status, { error }).fetchFn).save(makeKept(), makeWindowChange('timeOff.approve'));
  await assert.rejects(refused(403, 'Only one who may edit time off does this'), /Only one who may edit/);
  await assert.rejects(refused(409, 'The time off changed'), ConflictError);
});
