// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Hearing the database's changes over one connection: only the workspace told, never after leaving; a lost connection
 * opened again until it is, everyone called once it is; closed for good with the server.
 *
 * @remarks
 * The connection is a stand-in here; the real one is in `test/integration/changes.test.ts`.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { DbChanges, type Listener } from '../../src/infrastructure/database/changes.ts';

/** A connection that keeps what it is asked, refusing to open when told to. */
class FakeListener extends EventEmitter implements Listener {
  readonly asked: string[] = [];
  readonly #refusal: Error | null;

  /** One that opens, or that this error refuses. */
  constructor(refusal: Error | null) {
    super();
    this.#refusal = refusal;
  }

  /** Open, or refuse. */
  connect(): Promise<void> {
    this.asked.push('connect');
    return this.#refusal === null ? Promise.resolve() : Promise.reject(this.#refusal);
  }

  /** Keep the statement. */
  query(text: string): Promise<void> {
    this.asked.push(text);
    return Promise.resolve();
  }

  /** Close, and say so. */
  end(): Promise<void> {
    this.asked.push('end');
    this.emit('end');
    return Promise.resolve();
  }
}

/** Changes over stand-in connections, the nth refused by the nth refusal; the ones made and what was said lost. */
function heardOver(refusals: readonly (Error | null)[] = []): {
  readonly changes: DbChanges;
  readonly made: FakeListener[];
  readonly lost: string[];
} {
  const [made, lost]: [FakeListener[], string[]] = [[], []];
  const make = (): FakeListener => {
    const listener = new FakeListener(refusals[made.length] ?? null);
    made.push(listener);
    return listener;
  };
  return { changes: new DbChanges(make, (error) => lost.push(error.message)), made, lost };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

test('AC3: a change told in a workspace calls those who hear it, not those of another, nor one who left', async () => {
  const { changes, made } = heardOver();
  await changes.open();
  const heard: string[] = [];
  changes.hear('acme', () => heard.push('first'));
  const leave = changes.hear('acme', () => heard.push('second'));
  changes.hear('lumen', () => heard.push('lumen'));
  made[0]?.emit('notification', { payload: 'acme' });
  leave();
  made[0]?.emit('notification', { payload: 'acme' });
  made[0]?.emit('notification', {});
  assert.deepEqual(
    [made[0]?.asked, heard],
    [
      ['connect', 'LISTEN vikha_changes'],
      ['first', 'second', 'first'],
    ],
  );
});

test('AC5: a lost connection is opened again a second later, and again while it is refused; then everyone is called', async () => {
  const { changes, made, lost } = heardOver([null, new Error('still down')]);
  await changes.open();
  const heard: string[] = [];
  changes.hear('acme', () => heard.push('acme'));
  changes.hear('lumen', () => heard.push('lumen'));
  made[0]?.emit('error', new Error('terminated'));
  made[0]?.emit('end');
  await vi.advanceTimersByTimeAsync(999);
  const waited = made.length;
  await vi.advanceTimersByTimeAsync(1);
  const refused = [made.length, [...heard], made[1]?.asked];
  await vi.advanceTimersByTimeAsync(1000);
  made[2]?.emit('notification', { payload: 'acme' });
  assert.deepEqual([waited, refused], [1, [2, [], ['connect', 'end']]]);
  assert.deepEqual(
    [lost, heard, vi.getTimerCount()],
    [['terminated', 'not opened again yet: Error: still down'], ['acme', 'lumen', 'acme'], 0],
  );
});

test('whoever heard a workspace before the server listened is called once it does: a change told till then was told to nobody', async () => {
  const { changes } = heardOver();
  const heard: string[] = [];
  changes.hear('acme', () => heard.push('acme'));
  const before = [...heard];
  await changes.open();
  assert.deepEqual([before, heard], [[], ['acme']]);
});

test('a database that cannot be reached at the start is said by its own error, and nothing stays open', async () => {
  const { changes, made } = heardOver([new Error('refused')]);
  await assert.rejects(changes.open(), /^Error: refused$/u);
  await vi.advanceTimersByTimeAsync(5000);
  assert.deepEqual([made.length, made[0]?.asked], [1, ['connect', 'end']]);
});

test('closing ends whoever follows and the connection, which is not opened again', async () => {
  const { changes, made } = heardOver();
  await changes.open();
  const isClosingBefore = changes.closing.aborted;
  changes.end();
  const ending = [changes.closing.aborted, made[0]?.asked.includes('end')];
  await changes.close();
  await vi.advanceTimersByTimeAsync(5000);
  assert.deepEqual([isClosingBefore, ending, made[0]?.asked.at(-1), made.length], [false, [true, false], 'end', 1]);
});

test('closing while a lost connection waits to be opened again opens none', async () => {
  const { changes, made } = heardOver();
  await changes.open();
  made[0]?.emit('end');
  await changes.close();
  assert.deepEqual([vi.getTimerCount(), made.length, made[0]?.asked.includes('end')], [0, 1, false]);
});

test('a connection opened just as the server closes is closed at once', async () => {
  const { changes, made } = heardOver();
  const opening = changes.open();
  changes.end();
  await opening;
  assert.deepEqual([made[0]?.asked.at(-1), vi.getTimerCount()], ['end', 0]);
});
