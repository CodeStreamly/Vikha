// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's own sign-in on a real PostgreSQL as the app's role: its client kept once with its secret sealed; its
 * sessions kept by digest, ended, extended and dropped by their moment, and with the client that gave them; an address
 * one account's; a secret that cannot be opened; and a rollback that refuses to lose either.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import type { BegunSession } from '../../src/application/signInPorts.ts';
import { DbCopyClients } from '../../src/infrastructure/database/copyClients.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbSignInSessions } from '../../src/infrastructure/database/signInSessions.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import type { OwnSignIn } from '../../src/application/ownSignIn.ts';
import { makeApp } from '../../src/interface/http.ts';
import { ownSignIn } from '../../src/copySignIn.ts';
import { wire } from '../../src/wiring.ts';
import { makeEmail } from '../factories.ts';
import { makeCopyClient, makeSessionPerson, NOW } from '../ownSignIn.ts';
import { folder, KeptReports } from '../serving.ts';
import { FIXTURES } from '../support.ts';
import { makeKey } from '../workspaces.ts';
import { newerThan, rollBack, withDatabase, withMigrated } from './databases.ts';

/** The migration that made the tables. */
const MADE = '20261222090013_copy_sign_in.sql';

/** What a sign-in is begun with. */
const ASKED = { challenge: 'challenge-1', state: 'state-1', nonce: 'nonce-1' };

/** The digest of the n-th token, as SHA-256 writes one. */
function makeDigest(n: number): string {
  return String(n).padStart(64, '0');
}

/** A session of this person that ends in an hour, given by the client kept. */
function makeOwnSession(over: Parameters<typeof makeSessionPerson>[0] = {}, endsAt = NOW + 3600): BegunSession {
  return { person: makeSessionPerson(over), endsAt, client: 'client-1' };
}

/** The clients of a copy with this key, and where a secret it cannot open is reported. */
function clientsOver(db: Kysely<Database>, key = makeKey()): readonly [DbCopyClients, KeptReports] {
  const reports = new KeptReports();
  return [new DbCopyClients(db, new Sealer(key), reports), reports];
}

/** The sessions of a copy that keeps `client-1`. */
async function openSessions(db: Kysely<Database>): Promise<DbSignInSessions> {
  await clientsOver(db)[0].keep(makeCopyClient(), makeEmail());
  return new DbSignInSessions(db);
}

/** The address a copy's own sign-in is answered at. */
function registeredOf(own: OwnSignIn): string | undefined {
  return own.identities()?.returns?.registered();
}

/** The digests kept, in order. */
async function digests(db: Kysely<Database>): Promise<string[]> {
  const rows = await db.selectFrom('sign_in_sessions').select('token_hash').orderBy('token_hash').execute();
  return rows.map((row) => row.token_hash);
}

test('the client is kept once, the last one set, with who set it, its secret only sealed', async () => {
  await withMigrated(async (db) => {
    const [clients] = clientsOver(db);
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
    const [clients] = clientsOver(db);
    await clients.keep(makeCopyClient({ audience: { kind: 'company', domain: 'Acme.Example' } }), makeEmail());
    assert.deepEqual((await clients.kept())?.audience, { kind: 'company', domain: 'acme.example' });
  });
}, 60_000);

test('a session is found by its digest with its person until its moment, and by no other digest', async () => {
  await withMigrated(async (db) => {
    const sessions = await openSessions(db);
    const begun = await sessions.begin(makeDigest(1), makeOwnSession({ email: 'Dana@Acme.example' }), NOW);
    const found = [[1, NOW + 3599] as const, [1, NOW + 3600] as const, [2, NOW] as const];
    const live = await Promise.all(found.map(([digest, now]) => sessions.live(makeDigest(digest), now)));
    const kept = { person: makeSessionPerson(), endsAt: NOW + 3600 };
    assert.deepEqual([begun, live], ['begun', [kept, null, null]]);
  });
}, 60_000);

test('a session extended ends later; one that ended or was never kept is not extended', async () => {
  await withMigrated(async (db) => {
    const sessions = await openSessions(db);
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
    const sessions = await openSessions(db);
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
    const sessions = await openSessions(db);
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    await sessions.end(makeDigest(1));
    const other = makeOwnSession({ id: 'sub-other', email: 'DANA@acme.example' });
    const came = [
      await sessions.begin(makeDigest(2), other, NOW),
      await sessions.begin(makeDigest(3), makeOwnSession(), NOW),
    ];
    const known = [await sessions.accountWith(makeEmail('DANA')), await sessions.accountWith(makeEmail('pat'))];
    assert.deepEqual(
      [came, known, await digests(db)],
      [['address of another account', 'begun'], ['sub-dana', null], [makeDigest(3)]],
    );
  });
}, 60_000);

test('an account whose address changed takes the new one in every session, and its old address is free', async () => {
  await withMigrated(async (db) => {
    const sessions = await openSessions(db);
    const omar = makeOwnSession({ id: 'sub-omar', email: 'omar@acme.example' });
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    await sessions.begin(makeDigest(2), omar, NOW);
    await sessions.begin(makeDigest(3), makeOwnSession({ email: 'dana.reyes@acme.example' }), NOW);
    const freed = await sessions.begin(makeDigest(4), makeOwnSession({ id: 'sub-new' }), NOW);
    const live = await Promise.all([1, 2, 3, 4].map((n) => sessions.live(makeDigest(n), NOW)));
    assert.deepEqual(
      [freed, live.map((session) => session?.person.email)],
      ['begun', ['dana.reyes@acme.example', 'omar@acme.example', 'dana.reyes@acme.example', 'dana@acme.example']],
    );
  });
}, 60_000);

test('a session the database refuses for another reason is an error, not an address taken', async () => {
  await withMigrated(async (db) => {
    const sessions = await openSessions(db);
    await assert.rejects(sessions.begin('token-1', makeOwnSession(), NOW), /token_hash_check/);
  });
}, 60_000);

test('another client, or none, ends every session the one before it gave; a new secret or audience ends none; accounts stay', async () => {
  await withMigrated(async (db) => {
    const [clients] = clientsOver(db);
    const sessions = await openSessions(db);
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    const audience = { kind: 'anyone' } as const;
    await clients.keep(makeCopyClient({ audience, secret: () => 'client-secret-2' }), makeEmail());
    const same = await digests(db);
    await clients.keep(makeCopyClient({ id: 'client-2' }), makeEmail());
    const another = await digests(db);
    const second = { ...makeOwnSession(), client: 'client-2' };
    const begun = await sessions.begin(makeDigest(2), second, NOW);
    await clients.remove();
    assert.deepEqual(
      [same, another, begun, await digests(db), await clients.kept(), await sessions.accountWith(makeEmail())],
      [[makeDigest(1)], [], 'begun', [], null, 'sub-dana'],
    );
  });
}, 60_000);

test('a session of a client that is not the one kept does not begin, and keeps nothing of its account', async () => {
  await withMigrated(async (db) => {
    const sessions = await openSessions(db);
    const other = await sessions.begin(makeDigest(1), { ...makeOwnSession(), client: 'client-2' }, NOW);
    await clientsOver(db)[0].remove();
    const none = await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    assert.deepEqual(
      [other, none, await digests(db), await sessions.accountWith(makeEmail())],
      ['client gone', 'client gone', [], null],
    );
  });
}, 60_000);

test('sessions beginning while the client is removed leave none behind, whichever comes first', async () => {
  await withMigrated(async (db) => {
    const sessions = await openSessions(db);
    const begins = [1, 2, 3, 4].map((n) => sessions.begin(makeDigest(n), makeOwnSession(), NOW));
    await Promise.all([...begins, clientsOver(db)[0].remove()]);
    assert.deepEqual(await digests(db), []);
  });
}, 60_000);

test('a secret another key sealed is reported and none, and the client still counts as kept', async () => {
  await withMigrated(async (db) => {
    await clientsOver(db)[0].keep(makeCopyClient(), makeEmail());
    const [clients, reports] = clientsOver(db, makeKey(9));
    const kept = await clients.kept();
    assert.deepEqual(
      [kept?.id, kept?.secret(), reports.reports.map(([error, about]) => [error instanceof Error, about])],
      ['client-1', null, [[true, { source: 'sign-in client' }]]],
    );
  });
}, 60_000);

test('a running copy signs in with the client of its own once it keeps one, answered at its port or its public name', async () => {
  await withMigrated(async (db) => {
    const env = { VIKHA_KEY_FILE: join(mkdtempSync(join(tmpdir(), 'vikha-key-')), 'workspace.key') };
    const local = await ownSignIn({ ...env, VIKHA_PORT: '63300' }, db, new KeptReports());
    const before = local.identities();
    await local.keep(makeCopyClient(), makeEmail());
    const online = await ownSignIn({ ...env, ALLOWED_HOSTS: ' Plan.Acme.example ,' }, db, new KeptReports());
    const byDefault = await ownSignIn(env, db, new KeptReports());
    const url = new URL(local.identities()?.startUrl('google', 'http://127.0.0.1/auth/back', ASKED) ?? '');
    assert.deepEqual(
      [before, url.searchParams.get('client_id'), ...[local, online, byDefault].map(registeredOf)],
      [
        ...[null, 'client-1', 'http://127.0.0.1:63300/auth/back'],
        ...['https://plan.acme.example/auth/back', 'http://127.0.0.1:8080/auth/back'],
      ],
    );
  });
}, 60_000);

test('a server whose key no longer opens its client starts, reports it, and stays closed', async () => {
  await withDatabase(async (url) => {
    const root = folder();
    const env = { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
    const first = await wire(env, new KeptReports());
    await clientsOver(first.db, makeKey(9))[0].keep(makeCopyClient(), makeEmail());
    await first.db.destroy();
    const reports = new KeptReports();
    const { services, served, db } = await wire(env, reports);
    const app = makeApp(services, { static: root, hosts: new Set() }, served);
    const plan = await app.request('http://127.0.0.1/api/plan', { headers: { Host: '127.0.0.1' } });
    await db.destroy();
    assert.deepEqual([plan.status, reports.reports.map(([, about]) => about)], [401, [{ source: 'sign-in client' }]]);
  });
}, 60_000);

test('the tables roll back while nothing is kept, and the rollback stops while a client or an account is', async () => {
  await withMigrated(async (db) => {
    for (const file of newerThan(MADE)) await rollBack(db, file);
    const sessions = await openSessions(db);
    await assert.rejects(rollBack(db, MADE), {
      message: "copy_sign_in keeps the copy's own sign-in client; its secret would be lost",
    });
    await sessions.begin(makeDigest(1), makeOwnSession(), NOW);
    await clientsOver(db)[0].remove();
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
