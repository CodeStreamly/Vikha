// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Time off GanttApp's window saves: what Vikha cannot keep yet is refused before the server is asked, in the shape the
 * window reads, and all else reaches the store as it was entered.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saveTimeOff, type WindowTimeOff, type WindowTimeOffChange } from '../../../src/application/timeOff.ts';
import { makeKeptTimeOff } from '../../timeOff.ts';

/** Three days of leave as the window hands them back. */
function makeEntered(over: Partial<WindowTimeOff> = {}): WindowTimeOff {
  return { ...makeKeptTimeOff(), ...over };
}

/** A change Dana sends from the window, which read the leave as it stands in `state`. */
function makeSaid(action: WindowTimeOffChange['action'], state: string | null = null): WindowTimeOffChange {
  const read = { kind: 'leave', from: '2026-12-07', to: '2026-12-09', hours: null };
  return { action, by: 'dev-1', comment: '', summary: 's', seen: state === null ? null : { ...read, state } };
}

/** A refusal as GanttApp's window reads it. */
interface Refusal {
  readonly name: string;
  readonly message: string;
  readonly kind: unknown;
  readonly field: unknown;
}

/** What GanttApp's window reads of an error. */
function refusalOf(error: unknown): Refusal {
  assert.ok(error instanceof Error);
  const read = (name: string): unknown => Reflect.get(error, name);
  return { name: error.name, message: error.message, kind: read('kind'), field: read('field') };
}

/** What a save of this is refused with, null when it is kept, and what the store was handed. */
async function saved(off: WindowTimeOff, change: WindowTimeOffChange): Promise<readonly [Refusal | null, unknown[]]> {
  const handed: unknown[] = [];
  const store = {
    save: (...kept: unknown[]) => {
      handed.push(kept);
      return Promise.resolve(makeKeptTimeOff());
    },
  };
  const refusal = await saveTimeOff(store, off, change).then(() => null, refusalOf);
  return [refusal, handed];
}

void test('time off with no last day is refused at that field, in words that say to name it, and nothing is stored', async () => {
  const actions = ['timeOff.ask', 'timeOff.add', 'timeOff.edit'] as const;
  const saves = await Promise.all(actions.map((action) => saved(makeEntered({ to: null }), makeSaid(action))));
  const message = 'Name the last day: Vikha keeps no time off without one yet';
  const refused = [{ name: 'NoLastDayError', message, kind: undefined, field: 'to' }, []];
  assert.deepEqual(saves, [refused, refused, refused]);
});

void test('a person’s change of their own approved leave is refused as not there yet, whatever days it names', async () => {
  const change = makeSaid('timeOff.edit', 'approved');
  const saves = await Promise.all(['2026-12-10', null].map((to) => saved(makeEntered({ to }), change)));
  const message = 'Vikha cannot change approved leave of your own yet: withdraw it and ask again';
  const refused = [{ name: 'ComingLaterError', message, kind: 'soon', field: undefined }, []];
  assert.deepEqual(saves, [refused, refused]);
});

/** Saves the store is asked for as they were entered: whose leave it is, what is done and how it stood. */
const KEPT: readonly [string, string, WindowTimeOffChange][] = [
  ['a person’s own new leave', 'dev-1', makeSaid('timeOff.ask')],
  ['a change of a person’s own leave that waits', 'dev-1', makeSaid('timeOff.edit', 'asked')],
  ['a person’s own approved leave withdrawn', 'dev-1', makeSaid('timeOff.withdraw', 'approved')],
  ['a change of somebody else’s approved leave', 'pm-1', makeSaid('timeOff.edit', 'approved')],
];

for (const [name, person, change] of KEPT) {
  void test(`${name} reaches the store as it was entered`, async () => {
    const off = makeEntered({ person });
    assert.deepEqual(await saved(off, change), [null, [[off, change]]]);
  });
}
