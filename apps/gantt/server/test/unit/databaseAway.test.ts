// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pool telling a database that is away from a query it refused, and handing everything else on as it is.
 *
 * @remarks
 * The connections are stand-ins here; a real one the server closes is in `test/integration/database.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PostgresCursor, PostgresPool, PostgresPoolClient, PostgresQueryResult } from 'kysely';
import { StoreAwayError } from '../../src/application/ports.ts';
import { IDLE_MS, onceThere, tellingAway } from '../../src/infrastructure/database/away.ts';

/** An error with this code, as PostgreSQL's answers and the system's own have one. */
function coded(code: unknown, message = 'it failed'): Error {
  return Object.assign(new Error(message), { code });
}

/** A connection that answers every query with one row, or fails it with what it was given. */
class FakeClient implements PostgresPoolClient {
  readonly told: unknown[] = [];
  readonly #failure: unknown;

  /** One whose queries fail with this; none does for null. */
  constructor(failure: unknown) {
    this.#failure = failure;
  }

  query<R>(sql: string, parameters: readonly unknown[]): Promise<PostgresQueryResult<R>>;
  query<R>(cursor: PostgresCursor<R>): PostgresCursor<R>;
  /** Keep what is asked and answer it. */
  query<R>(
    asked: string | PostgresCursor<R>,
    parameters?: readonly unknown[],
  ): Promise<PostgresQueryResult<R>> | PostgresCursor<R> {
    if (typeof asked !== 'string') return asked;
    this.told.push([asked, parameters]);
    const answer = Promise.withResolvers<PostgresQueryResult<R>>();
    if (this.#failure === null) answer.resolve({ command: 'SELECT', rowCount: 0, rows: [] });
    else answer.reject(this.#failure);
    return answer.promise;
  }

  /** Keep how it was given back. */
  release(destroy?: boolean): void {
    this.told.push(['release', destroy]);
  }
}

/** A pool that gives this connection, or fails with the error given in its place. */
function poolOf(given: FakeClient | Error, told: string[] = []): PostgresPool {
  return {
    options: { max: 4 },
    connect: () => (given instanceof Error ? Promise.reject(given) : Promise.resolve(given)),
    end: () => {
      told.push('end');
      return Promise.resolve();
    },
  };
}

/** A pool that gives these connections in turn, one at each ask, and fails when asked once more. */
function poolInTurn(...given: FakeClient[]): PostgresPool {
  const next = (): Promise<FakeClient> => {
    const client = given.shift();
    return client === undefined ? Promise.reject(new Error('asked once more')) : Promise.resolve(client);
  };
  return { ...poolOf(new Error('never given')), connect: next };
}

/** What a query over a connection that fails with this is answered with. */
async function failedWith(failure: unknown): Promise<unknown> {
  const client = await tellingAway(poolOf(new FakeClient(failure))).connect();
  return client.query('SELECT 1', []).then(
    () => null,
    (error: unknown) => error,
  );
}

test.each([
  ['PostgreSQL is going down', coded('57P01')],
  ['PostgreSQL crashed', coded('57P02')],
  ['PostgreSQL is not up yet', coded('57P03')],
  ['nobody listens', coded('ECONNREFUSED')],
  ['the connection was cut', coded('ECONNRESET')],
  ['the connection was closed under a write', coded('EPIPE')],
  ['its host is not there', coded('ENOTFOUND')],
  ['its host cannot be looked up now', coded('EAI_AGAIN')],
  ['PostgreSQL has no connection to spare', coded('53300')],
  ['its pooler has none', coded('XX000', '(EMAXCONNSESSION) max clients reached in session mode')],
  ['the connection ended', new Error('Connection terminated unexpectedly')],
  ['the connection had failed before', new Error('Client has encountered a connection error and is not queryable')],
])('a query fails as one of a database that is away when %s', async (_why, failure) => {
  const error = await failedWith(failure);
  assert.ok(error instanceof StoreAwayError);
  assert.deepEqual([error.message, error.cause], [`The database is away: ${failure.message}`, failure]);
});

test.each([
  ['a refused value', coded('23505')],
  ['a refused value whose words are those of a lost connection', coded('23505', 'Connection terminated')],
  ['an error of its own code', coded('XX000', 'cache lookup failed')],
  ['an error with no code', new Error('the last Connection terminated')],
  ['words that only begin so', new Error('it is not queryable by you')],
  ['a code that is no text', coded(57, 'odd')],
  ['what is no error', { code: '57P01' }],
])('a query fails with %s as it came', async (_what, failure) => {
  assert.equal(await failedWith(failure), failure);
});

test('a connection that cannot be opened fails as one of a database that is away', async () => {
  const refused = coded('ECONNREFUSED', 'connect ECONNREFUSED');
  await assert.rejects(tellingAway(poolOf(refused)).connect(), (error: Error) => {
    assert.deepEqual([error instanceof StoreAwayError, error.cause], [true, refused]);
    return true;
  });
});

test('everything else reaches the pool and its connection as it was asked', async () => {
  const [connection, ended] = [new FakeClient(null), new Array<string>()];
  const pool = tellingAway(poolOf(connection, ended));
  const client = await pool.connect();
  const cursor: PostgresCursor<unknown> = { read: () => Promise.resolve([]), close: () => Promise.resolve() };
  assert.deepEqual(await client.query('SELECT $1', [7]), { command: 'SELECT', rowCount: 0, rows: [] });
  assert.equal(client.query(cursor), cursor);
  client.release(true);
  await pool.end();
  assert.deepEqual(connection.told, [
    ['SELECT $1', [7]],
    ['release', true],
  ]);
  assert.deepEqual([pool.options, ended], [{ max: 4 }, ['end']]);
});

test.each([
  ['closed when it told that the database is away', coded('57P01'), true],
  ['kept when it only refused the query', coded('23505'), false],
])('a connection given back after a failed query is %s', async (_what, failure, isClosed) => {
  const connection = new FakeClient(failure);
  const client = await tellingAway(poolOf(connection)).connect();
  await assert.rejects(client.query('SELECT 1', []));
  client.release(false);
  assert.deepEqual(connection.told.at(-1), ['release', isClosed]);
});

test('a connection that waited unused as long as the pool lets one wait is closed, and another is given', async () => {
  const [slept, fresh] = [new FakeClient(null), new FakeClient(null)];
  let now = 1_000;
  const pool = tellingAway(poolInTurn(slept, slept, fresh), () => now);
  (await pool.connect()).release(false);
  now += IDLE_MS;
  const client = await pool.connect();
  await client.query('SELECT 1', []);
  assert.deepEqual(
    [slept.told, fresh.told],
    [
      [
        ['release', false],
        ['release', true],
      ],
      [['SELECT 1', []]],
    ],
  );
});

test('a connection given back a moment ago is given again, however long it was in use', async () => {
  const connection = new FakeClient(null);
  let now = 1_000;
  const pool = tellingAway(poolOf(connection), () => now);
  const first = await pool.connect();
  now += IDLE_MS;
  first.release(false);
  now += IDLE_MS - 1;
  await (await pool.connect()).query('SELECT 1', []);
  assert.deepEqual(connection.told, [
    ['release', false],
    ['SELECT 1', []],
  ]);
});

test('when every connection of the pool slept, each is closed before one is opened', async () => {
  const [one, two, opened] = [new FakeClient(null), new FakeClient(null), new FakeClient(null)];
  let now = 1_000;
  const pool = tellingAway(poolInTurn(one, two, two, one, opened), () => now);
  const [first, second] = [await pool.connect(), await pool.connect()];
  first.release(false);
  second.release(false);
  now += 2 * IDLE_MS;
  (await pool.connect()).release(false);
  assert.deepEqual(
    [one.told.at(-1), two.told.at(-1), opened.told],
    [['release', true], ['release', true], [['release', false]]],
  );
});

/** What is asked fails with each of these in turn, then answers how often it was asked. */
function failingWith(...failures: Error[]): () => Promise<number> {
  let asked = 0;
  return () => {
    asked += 1;
    const failure = failures.shift();
    return failure === undefined ? Promise.resolve(asked) : Promise.reject(failure);
  };
}

test('what a server asks of a database that is away is asked again until it answers', async () => {
  const ask = failingWith(coded('53300'), new StoreAwayError('The database is away'), coded('ECONNREFUSED'));
  assert.equal(await onceThere(ask, [0, 0, 0]), 4);
});

test('a database still away after the last wait is told by its own error', async () => {
  const last = coded('57P03', 'the database system is starting up');
  await assert.rejects(onceThere(failingWith(coded('53300'), last), [0]), last);
});

test('what the database refused is not asked again', async () => {
  const refused = coded('42P01', 'relation does not exist');
  const ask = failingWith(refused);
  await assert.rejects(onceThere(ask, [0]), refused);
  assert.equal(await ask(), 2);
});
