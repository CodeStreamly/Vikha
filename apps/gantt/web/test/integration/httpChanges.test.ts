// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's stream of changes over the browser's EventSource: what each event tells, and what an error means.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Told } from '../../src/application/changePorts.ts';
import { httpChanges } from '../../src/infrastructure/httpChanges.ts';

type Listener = (event: { readonly data?: unknown }) => void;

/** The browser's EventSource, sending what the test sends. */
class FakeEventSource {
  static last: FakeEventSource | null = null;
  readyState = 1;
  readonly path: string;
  readonly #listeners = new Map<string, Listener>();

  constructor(path: string) {
    this.path = path;
    FakeEventSource.last = this;
  }

  addEventListener(type: string, listener: Listener): void {
    this.#listeners.set(type, listener);
  }

  close(): void {
    this.readyState = 2;
  }

  /** The server sends an event of this name, or the browser an `error`. */
  send(type: string, sent?: unknown): void {
    this.#listeners.get(type)?.({ data: sent });
  }
}

/** A stream opened, what it told, and its source. */
function openStream() {
  const told: Told[] = [];
  const close = httpChanges(FakeEventSource).open((one) => told.push(one));
  const source = FakeEventSource.last;
  if (source === null) throw new Error('no stream was opened');
  return { told, close, source };
}

void test('each event of the stream tells what it says, a mark with it where there is one', () => {
  const { told, source } = openStream();
  source.send('now', '053cdcd7.4c2cbfad');
  source.send('changed', '053cdcd7.b1e09f35');
  source.send('beat', 'beat');
  source.send('gone', 'gone');
  assert.equal(source.path, '/api/changes?readAt=beat');
  assert.deepEqual(told, [
    { kind: 'now', mark: '053cdcd7.4c2cbfad' },
    { kind: 'changed', mark: '053cdcd7.b1e09f35' },
    { kind: 'beat' },
    { kind: 'gone' },
  ]);
});

void test('a beat tells when the tasks were last read where it carries that moment, else only that the stream is alive', () => {
  const { told, source } = openStream();
  for (const carried of [
    '2026-12-03T14:05',
    'beat',
    '',
    '2026-12-03',
    '2026-12-03T14:05 or so',
    'at 2026-12-03T14:05',
    7,
  ])
    source.send('beat', carried);
  const [moment, ...others] = told;
  assert.deepEqual(moment, { kind: 'beat', readAt: '2026-12-03T14:05' });
  assert.deepEqual(others, Array(6).fill({ kind: 'beat' }));
});

void test('a mark the page cannot read is a stream lost, never taken as a mark', () => {
  const { told, source } = openStream();
  for (const mark of ['', '053c', '053c.', '.4c2c', '053c.4c2c.b1e0', 7, undefined]) source.send('changed', mark);
  assert.deepEqual(told, Array(7).fill({ kind: 'lost' }));
});

void test('AC5: a break the browser mends itself tells nothing; a stream it gave up on is lost', () => {
  const { told, source } = openStream();
  source.readyState = 0;
  source.send('error');
  const mending = told.length;
  source.readyState = 2;
  source.send('error');
  assert.deepEqual([mending, told], [0, [{ kind: 'lost' }]]);
});

void test('AC7: closing closes the browser’s connection', () => {
  const { close, source } = openStream();
  const open = source.readyState;
  close();
  assert.deepEqual([open, source.readyState], [1, 2]);
});
