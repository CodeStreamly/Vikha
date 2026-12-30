// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's sign-in client on trial on a real PostgreSQL as the app's role: kept once with its secret sealed, each
 * save an attempt of its own; taken into use by the account that passed, all at once or not at all; and the migration
 * that made it, forward over a client kept before and back only while nothing would be lost.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSignInSessions } from '../../src/infrastructure/database/signInSessions.ts';
import { makeEmail } from '../factories.ts';
import { makeCopyClient, makeSessionPerson, NOW } from '../ownSignIn.ts';
import { makePassing, makeToTry } from '../signInClients.ts';
import { makeKey } from '../workspaces.ts';
import { newerThan, rollBack, runFile, withMigrated } from './databases.ts';
import { clientsOver, takenIntoUse, tried } from './ownClients.ts';
import { untilWaiting } from './waiting.ts';

/** The migration that made the table. */
const MADE = '20261223190859_sign_in_trials.sql';

/** A moment as the stores give it: ISO 8601 in UTC, to the second. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

/** A digest as SHA-256 writes one. */
const DIGEST = '1'.padStart(64, '0');

/** Dana signed in with the client in use, for an hour. */
async function signedIn(db: Kysely<Database>): Promise<DbSignInSessions> {
  const sessions = new DbSignInSessions(db);
  await sessions.begin(DIGEST, { person: makeSessionPerson(), endsAt: NOW + 3600, client: 'client-1' }, NOW);
  return sessions;
}

/** `client-1` in use with Dana signed in by it, and `client-2` on trial beside it. */
async function triedBeside(db: Kysely<Database>): Promise<{
  readonly over: ReturnType<typeof clientsOver>;
  readonly sessions: DbSignInSessions;
  readonly attempt: string;
}> {
  const over = clientsOver(db);
  await takenIntoUse(over);
  const sessions = await signedIn(db);
  const { attempt } = await over.trials.keep(makeToTry(), 'Dana Reyes');
  return { over, sessions, attempt };
}

test('one client is on trial, the last saved, an attempt of its own, its secret only sealed', async () => {
  await withMigrated(async (db) => {
    const { trials } = clientsOver(db);
    const none = await trials.kept();
    const first = await trials.keep(makeToTry({ id: 'client-1' }), 'Omar Reed');
    await trials.fail(first.attempt, { kind: 'wrongSecret', reason: 'The OAuth client was not found.' });
    const failed = await trials.kept();
    const next = await trials.keep(makeToTry({ audience: 'anyone' }), 'Dana Reyes');
    const kept = await trials.kept();
    const { rows } = await sql<{ row: string }>`select sign_in_trials::text as row from sign_in_trials`.execute(db);
    const written = [JSON.stringify(kept), ...rows.map((row) => row.row)].join('\n');
    assert.deepEqual(
      [none, { ...failed?.failure, at: '' }, kept?.id, kept?.audience, kept?.set.by, kept?.failure, kept?.secret()],
      [
        ...[null, { kind: 'wrongSecret', reason: 'The OAuth client was not found.', at: '' }, 'client-2', 'anyone'],
        ...['Dana Reyes', null, 'client-secret-2'],
      ],
    );
    assert.deepEqual([kept?.attempt === next.attempt, next.attempt === first.attempt], [true, false]);
    assert.deepEqual([rows.length, written.includes('client-secret')], [1, false]);
    assert.match(kept?.set.at ?? '', MOMENT);
  });
}, 60_000);

test('a trial replaced since neither fails nor comes into use; the one in use and its sessions stay', async () => {
  await withMigrated(async (db) => {
    const { over, sessions, attempt } = await triedBeside(db);
    await over.trials.keep(makeToTry({ id: 'client-3' }), 'Dana Reyes');
    await over.trials.fail(attempt, { kind: 'cancelled', reason: '' });
    const late = await over.clients.keep(attempt, makePassing());
    const [inUse, trial, live] = [
      await over.clients.kept(),
      await over.trials.kept(),
      await sessions.live(DIGEST, NOW),
    ];
    assert.deepEqual([late, inUse?.id, trial?.id, trial?.failure], [null, 'client-1', 'client-3', null]);
    assert.equal(live?.person.email, 'dana@acme.example');
  });
}, 60_000);

test('the client that passed is in use with who passed it, closed to their company, and none is on trial', async () => {
  await withMigrated(async (db) => {
    const over = clientsOver(db);
    const { attempt, set } = await over.trials.keep(makeToTry(), 'Omar Reed');
    const used = await over.clients.keep(attempt, makePassing({ email: 'Dana@Acme.example', domain: 'Acme.Example' }));
    const kept = await over.clients.kept();
    assert.deepEqual(
      [kept?.id, kept?.audience, kept?.set, kept?.tested?.name, kept?.tested?.email, kept?.secret()],
      [
        ...['client-2', { kind: 'company', domain: 'acme.example' }, set, 'Dana Reyes', 'dana@acme.example'],
        'client-secret-2',
      ],
    );
    assert.deepEqual([used?.tested, await over.trials.kept()], [kept?.tested, null]);
    assert.match(kept?.tested?.at ?? '', MOMENT);
  });
}, 60_000);

test('a sign-in by the client before, still beginning when another comes into use, is over with it', async () => {
  await withMigrated(async (db) => {
    const { over, sessions, attempt } = await triedBeside(db);
    const begun = '2'.padStart(64, '0');
    const { keeping } = await db.transaction().execute(async (trx) => {
      await trx.selectFrom('copy_sign_in').select('id').where('client_id', '=', 'client-1').forShare().execute();
      const waiting = over.clients.keep(attempt, makePassing());
      await untilWaiting(trx);
      await sql`insert into sign_in_sessions (token_hash, sub, email, name, expires_at)
        select ${begun}, sub, email, name, expires_at from sign_in_sessions`.execute(trx);
      return { keeping: waiting };
    });
    const used = await keeping;
    const left = await Promise.all([DIGEST, begun].map((digest) => sessions.live(digest, NOW)));
    assert.deepEqual([used?.id, left], ['client-2', [null, null]]);
  });
}, 60_000);

test('a client for a company is not taken into use by an account of none, and stays on trial', async () => {
  await withMigrated(async (db) => {
    const { over, sessions, attempt } = await triedBeside(db);
    await assert.rejects(over.clients.keep(attempt, makePassing({ domain: null })), {
      name: 'RangeError',
      message: 'a client for a company is passed by an account of none',
    });
    const live = await sessions.live(DIGEST, NOW);
    const left = [(await over.clients.kept())?.id, (await over.trials.kept())?.attempt, live?.person.id];
    assert.deepEqual(left, ['client-1', attempt, 'sub-dana']);
  });
}, 60_000);

test('#430 AC4: a trial that failed says how and at which moment, until its client is saved again', async () => {
  await withMigrated(async (db) => {
    const { trials } = clientsOver(db);
    const { attempt } = await trials.keep(makeToTry(), 'Dana Reyes');
    await sql`update sign_in_trials set set_at = '2026-12-22T10:30:00Z', updated_at = '2026-12-22T10:30:00Z'`.execute(
      db,
    );
    await trials.fail(attempt, { kind: 'cancelled', reason: '' });
    const failed = await trials.kept();
    assert.deepEqual([failed?.failure?.kind, failed?.set.at], ['cancelled', '2026-12-22T10:30:00Z']);
    assert.match(failed?.failure?.at ?? '', MOMENT);
    assert.notEqual(failed?.failure?.at, '2026-12-22T10:30:00Z');
    assert.equal((await trials.keep(makeToTry(), 'Dana Reyes')).failure, null);
  });
}, 60_000);

test('#430 AC4: the client in use is put on trial again as it is kept, and signs people in all the while', async () => {
  await withMigrated(async (db) => {
    const over = clientsOver(db);
    const none = await over.trials.again('client-1');
    await takenIntoUse(over);
    const sessions = await signedIn(db);
    const [inUse, other, again] = [
      await over.clients.kept(),
      await over.trials.again('client-3'),
      await over.trials.again('client-1'),
    ];
    assert.deepEqual([none, other], [null, null]);
    assert.deepEqual(
      [again?.id, again?.audience, again?.failure, again?.secret(), again?.set],
      ['client-1', 'company', null, 'client-secret-1', inUse?.set],
    );
    const passed = await over.clients.keep(again?.attempt ?? '', makePassing({ name: 'Omar Reed' }));
    const live = await sessions.live(DIGEST, NOW);
    assert.deepEqual(
      [passed?.tested?.name, passed?.secret(), live?.person.id],
      ['Omar Reed', 'client-secret-1', 'sub-dana'],
    );
  });
}, 60_000);

test('#430 AC4: a client in use for anyone is tried again for anyone; none is while another is on trial', async () => {
  await withMigrated(async (db) => {
    const over = clientsOver(db);
    await takenIntoUse(over, makeCopyClient({ audience: { kind: 'anyone' } }));
    const again = await over.trials.again('client-1');
    await over.trials.keep(makeToTry(), 'Dana Reyes');
    const beside = await over.trials.again('client-1');
    assert.deepEqual([again?.audience, beside, (await over.trials.kept())?.id], ['anyone', null, 'client-2']);
  });
}, 60_000);

test('a trial dropped leaves the client in use; the client removed takes the trial with it', async () => {
  await withMigrated(async (db) => {
    const over = clientsOver(db);
    await takenIntoUse(over);
    await tried(over, makeCopyClient({ id: 'client-2' }));
    await over.trials.drop();
    const dropped = [await over.trials.kept(), (await over.clients.kept())?.id];
    await tried(over, makeCopyClient({ id: 'client-2' }));
    await over.clients.remove();
    assert.deepEqual([dropped, await over.trials.kept(), await over.clients.kept()], [[null, 'client-1'], null, null]);
  });
}, 60_000);

test('a secret on trial that another key sealed is reported and none', async () => {
  await withMigrated(async (db) => {
    await clientsOver(db).trials.keep(makeToTry(), 'Dana Reyes');
    const { trials, reports } = clientsOver(db, makeKey(9));
    const kept = await trials.kept();
    assert.deepEqual(
      [kept?.id, kept?.secret(), reports.reports.map(([, about]) => about)],
      ['client-2', null, [{ source: 'sign-in client' }]],
    );
  });
}, 60_000);

test('a client with no trial behind it was set when its row last changed, and names nobody who tried it', async () => {
  await withMigrated(async (db) => {
    for (const file of [...newerThan(MADE), MADE]) await rollBack(db, file);
    await sql`insert into copy_sign_in (id, client_id, sealed_secret, audience, set_by, updated_at)
      values (1, 'client-1', 'a.b.c', null, ${makeEmail()}, '2026-12-22T10:30:00Z')`.execute(db);
    await runFile(db, join(MIGRATIONS, MADE));
    const kept = await clientsOver(db).clients.kept();
    assert.deepEqual([kept?.set, kept?.tested], [{ by: makeEmail(), at: '2026-12-22T10:30:00Z' }, null]);
  });
}, 60_000);

test('the migration rolls back over an untried client, and stops while a trial or who passed is kept', async () => {
  await withMigrated(async (db) => {
    for (const file of newerThan(MADE)) await rollBack(db, file);
    const { trials } = clientsOver(db);
    await sql`insert into copy_sign_in (id, client_id, sealed_secret, set_by, tested_name, tested_email, tested_at)
      values (1, 'client-1', 'a.b.c', 'Dana', 'Dana', ${makeEmail()}, now())`.execute(db);
    await trials.keep(makeToTry(), 'Dana Reyes');
    await assert.rejects(rollBack(db, MADE), {
      message: 'sign_in_trials keeps a sign-in client on trial; its secret would be lost',
    });
    await trials.drop();
    await assert.rejects(rollBack(db, MADE), {
      message: 'copy_sign_in keeps who passed the trial of the client in use; it would be lost',
    });
    await sql`update copy_sign_in set tested_name = null, tested_email = null, tested_at = null`.execute(db);
    await rollBack(db, MADE);
    const { rows } = await sql<{ client_id: string }>`select client_id from copy_sign_in`.execute(db);
    assert.deepEqual(rows, [{ client_id: 'client-1' }]);
  });
}, 60_000);
