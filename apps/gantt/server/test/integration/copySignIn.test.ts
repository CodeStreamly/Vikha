// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's own sign-in on a real PostgreSQL as the app's role: its client kept once with its secret sealed; its
 * sessions kept by digest, ended, extended and dropped by their moment; an address one account's; and a rollback that
 * refuses to lose either.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { OwnSession } from '../../src/application/signInPorts.ts';
import { DbCopyClients } from '../../src/infrastructure/database/copyClients.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSignInSessions } from '../../src/infrastructure/database/signInSessions.ts';
import { sealerOf } from '../../src/environment.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { ownIdentities } from '../../src/served.ts';
import { makeEmail } from '../factories.ts';
import { makeCopyClient, makeSessionPerson, NOW } from '../ownSignIn.ts';
import { makeKey } from '../workspaces.ts';
import { newerThan, rollBack, withMigrated } from './databases.ts';

/** The migration that made the tables. */
const MADE = '20261222090013_copy_sign_in.sql';

/** What a sign-in is begun with. */
const ASKED = { challenge: 'challenge-1', state: 'state-1', nonce: 'nonce-1' };

/** The digest of the n-th token, as SHA-256 writes one. */
function makeDigest(n: number): string {
  return String(n).padStart(64, '0');
}

/** A session of this person that ends in an hour. */
function makeOwnSession(over: Parameters<typeof makeSessionPerson>[0] = {}, endsAt = NOW + 3600): OwnSession {
  return { person: makeSessionPerson(over), endsAt };
}

/** The digests kept, in order. */
async function digests(db: Kysely<Database>): Promise<string[]> {
  const rows = await db.selectFrom('sign_in_sessions').select('token_hash').orderBy('token_hash').execute();
  return rows.map((row) => row.token_hash);
}

test('the client is kept once, the last one set, with who set it, its secret only sealed', async () => {
  await withMigrated(async (db) => {
    const clients = new DbCopyClients(db, new Sealer(makeKey()));
    const none = await clients.kept();
    await clients.keep(makeCopyClient(), makeEmail());
    const first = await clients.kept();
    const next = makeCopyClient({ id: 'client-2', audience: { kind: 'anyone' }, secret: () => 'client-secret-2' });
    await clients.keep(next, makeEmail('omar'));
    const kept = await clients.kept();
    const { rows } = await sql<{ row: string }>`select copy_sign_in::text as row from copy_sign_in`.execute(db);
    const written = rows.map((row) => row.row).join('\n');
    assert.deepEqual(
      [none, first?.id, first?.audience, kept?.id, kept?.audience, kept?.secret(), JSON.stringify(kept)],
      [
        ...[null, 'client-1', { kind: 'company', domain: 'acme.example' }, 'client-2', { kind: 'anyone' }],
        ...['client-secret-2', '{"id":"client-2","audience":{"kind":"anyone"}}'],
      ],
    );
    assert.deepEqual(
      [rows.length, written.includes('omar@acme.example'), written.includes('client-secret')],
      [1, true, false],
    );
  });
}, 60_000);

test('a company is kept in lower case, as Google names it', async () => {
  await withMigrated(async (db) => {
    const clients = new DbCopyClients(db, new Sealer(makeKey()));
    await clients.keep(makeCopyClient({ audience: { kind: 'company', domain: 'Acme.Example' } }), makeEmail());
    assert.deepEqual((await clients.kept())?.audience, { kind: 'company', domain: 'acme.example' });
  });
}, 60_000);

test('a session is found by its digest with its person until its moment, and by no other digest', async () => {
  await withMigrated(async (db) => {
    const sessions = new DbSignInSessions(db);
    const hasBegun = await sessions.begin(makeDigest(1), makeOwnSession({ email: 'Dana@Acme.example' }), NOW);
    const found = [[1, NOW + 3599] as const, [1, NOW + 3600] as const, [2, NOW] as const];
    const live = await Promise.all(found.map(([digest, now]) => sessions.live(makeDigest(digest), now)));
    assert.deepEqual([hasBegun, live], [true, [makeOwnSession(), null, null]]);
  });
}, 60_000);

test('a session extended ends later; one that ended or was never kept is not extended', async () => {
  await withMigrated(async (db) => {
    const sessions = new DbSignInSessions(db);
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    await sessions.begin(makeDigest(2), makeOwnSession(), NOW);
    const extended = [
      await sessions.extend(makeDigest(1), NOW + 7200, NOW + 3599),
      await sessions.extend(makeDigest(2), NOW + 7200, NOW + 3600),
      await sessions.extend(makeDigest(3), NOW + 7200, NOW),
    ];
    const ends = [await sessions.live(makeDigest(1), NOW), await sessions.live(makeDigest(2), NOW)];
    assert.deepEqual(
      [extended, ends.map((s) => s?.endsAt)],
      [
        [true, false, false],
        [NOW + 7200, NOW + 3600],
      ],
    );
  });
}, 60_000);

test('a session ended leaves no row, the others stay, and the next sign-in drops those past their moment', async () => {
  await withMigrated(async (db) => {
    const sessions = new DbSignInSessions(db);
    for (const n of [1, 2, 3]) await sessions.begin(makeDigest(n), makeOwnSession({}, NOW + n), NOW);
    await sessions.end(makeDigest(3));
    const afterEnd = await digests(db);
    await sessions.begin(makeDigest(4), makeOwnSession(), NOW + 1);
    assert.deepEqual(
      [afterEnd, await digests(db)],
      [
        [makeDigest(1), makeDigest(2)],
        [makeDigest(2), makeDigest(4)],
      ],
    );
  });
}, 60_000);

test("an address stays its first account's after they sign out: another account with it is refused, whatever its case", async () => {
  await withMigrated(async (db) => {
    const sessions = new DbSignInSessions(db);
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    await sessions.end(makeDigest(1));
    const other = makeOwnSession({ id: 'sub-other', email: 'DANA@acme.example' });
    const isOtherIn = await sessions.begin(makeDigest(2), other, NOW);
    const isFirstIn = await sessions.begin(makeDigest(3), makeOwnSession(), NOW);
    assert.deepEqual([isOtherIn, isFirstIn, await digests(db)], [false, true, [makeDigest(3)]]);
  });
}, 60_000);

test('an account whose address changed takes the new one in every session, and its old address is free', async () => {
  await withMigrated(async (db) => {
    const sessions = new DbSignInSessions(db);
    const omar = makeOwnSession({ id: 'sub-omar', email: 'omar@acme.example' });
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    await sessions.begin(makeDigest(2), omar, NOW);
    await sessions.begin(makeDigest(3), makeOwnSession({ email: 'dana.reyes@acme.example' }), NOW);
    const isFree = await sessions.begin(makeDigest(4), makeOwnSession({ id: 'sub-new' }), NOW);
    const live = await Promise.all([1, 2, 3, 4].map((n) => sessions.live(makeDigest(n), NOW)));
    assert.deepEqual(
      [isFree, live.map((session) => session?.person.email)],
      [true, ['dana.reyes@acme.example', 'omar@acme.example', 'dana.reyes@acme.example', 'dana@acme.example']],
    );
  });
}, 60_000);

test('a session the database refuses for another reason is an error, not an address taken', async () => {
  await withMigrated(async (db) => {
    await assert.rejects(new DbSignInSessions(db).begin('token-1', makeOwnSession(), NOW), /token_hash_check/);
  });
}, 60_000);

test('a copy signs in with a client of its own only once it keeps one', async () => {
  await withMigrated(async (db) => {
    const env = { VIKHA_KEY_FILE: join(mkdtempSync(join(tmpdir(), 'vikha-key-')), 'workspace.key') };
    const before = await ownIdentities(env, db);
    await new DbCopyClients(db, sealerOf(env)).keep(makeCopyClient(), makeEmail());
    const url = new URL((await ownIdentities(env, db))?.startUrl('google', 'http://127.0.0.1/auth/back', ASKED) ?? '');
    assert.deepEqual([before, url.searchParams.get('client_id')], [null, 'client-1']);
  });
}, 60_000);

test('the tables roll back while nothing is kept, and the rollback stops while a client or an account is', async () => {
  await withMigrated(async (db) => {
    for (const file of newerThan(MADE)) await rollBack(db, file);
    await new DbCopyClients(db, new Sealer(makeKey())).keep(makeCopyClient(), makeEmail());
    await assert.rejects(rollBack(db, MADE), {
      message: "copy_sign_in keeps the copy's own sign-in client; its secret would be lost",
    });
    await db.deleteFrom('copy_sign_in').execute();
    const sessions = new DbSignInSessions(db);
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    await sessions.end(makeDigest(1));
    await assert.rejects(rollBack(db, MADE), {
      message: 'sign_in_accounts keeps whose each address is; another account could come with it',
    });
    await db.deleteFrom('sign_in_accounts').execute();
    await rollBack(db, MADE);
    const { rows } = await sql<{
      left: string | null;
    }>`select to_regclass('public.copy_sign_in')::text as left`.execute(db);
    assert.deepEqual(rows, [{ left: null }]);
  });
}, 60_000);
