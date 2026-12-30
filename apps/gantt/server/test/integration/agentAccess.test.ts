// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Outside AI clients' access in a real PostgreSQL: a client registers, a person allows it, the code becomes tokens
 * once even when two exchanges race, a refresh token turns once, a second use revokes the grant, and the schema keeps
 * only digests; the list of connections takes as many queries for one client as for twenty.
 *
 * @remarks
 * The PKCE pair is RFC 7636 Appendix B's. The clock stands still at 15 Jan 2027 unless a test moves it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { test } from 'vitest';
import { AgentAccess } from '../../src/application/access.ts';
import type { Connection, GrantPerson } from '../../src/domain/access.ts';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { NodeSecrets } from '../../src/infrastructure/secrets.ts';
import { makeCodePlace, StoppedMoment } from '../access.ts';
import {
  CALLBACK,
  makeAgentClient,
  makeConnection,
  makeGrantPerson,
  makeIssuedCode,
  makeIssuedToken,
  makeRegistration,
  makeTokenAsk,
  RESOURCE,
} from '../factories.ts';
import { issued, PAIR } from './agentGrants.ts';
import { COPY_WORKSPACE, copyWorkspaceId, queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

test('a registered client is read back with its name and redirect URIs; an id that is no UUID, or of no client, finds none, and so does an unknown code', async () => {
  await withWorkspace(async (db) => {
    const [store, whole] = [new DbAgentAccess(db, COPY_WORKSPACE), new DbAgentConnections(db)];
    const access = new AgentAccess({ store, whole, secrets: new NodeSecrets(), moment: new StoppedMoment() });
    const client = await access.register(
      makeRegistration({ redirectUris: [CALLBACK, 'https://agent.acme.example/cb'] }),
    );
    assert.deepEqual(
      [
        await whole.client(client.id),
        await whole.client(client.id.toUpperCase()),
        await whole.client('client-1'),
        await whole.client(`0${client.id}`),
        await whole.client(`${client.id}0`),
        await whole.client(client.id.replace(/^.{8}/u, '00000000')),
        await whole.code('b'.repeat(64)),
      ],
      [
        { id: client.id, name: 'Acme Agent', redirectUris: [CALLBACK, 'https://agent.acme.example/cb'] },
        { id: client.id, name: 'Acme Agent', redirectUris: [CALLBACK, 'https://agent.acme.example/cb'] },
        null,
        null,
        null,
        null,
        null,
      ],
    );
  });
});

/** The clients kept, each with the workspace it is kept in. */
async function clientsKept(
  db: Parameters<Parameters<typeof withMigrated>[0]>[0],
): Promise<readonly { readonly id: string; readonly at: string }[]> {
  const kept = sql<{ id: string; at: string }>`SELECT id::text, workspace_id::text AS at FROM agent_clients`;
  return (await kept.execute(db)).rows;
}

test('of the clients nobody let in the newest thousand are kept; one let in once, or whose code waits, stays however old', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [granted, coded, oldest] = [randomUUID(), randomUUID(), randomUUID()];
    const scope = scopeFor(acme);
    await sql`INSERT INTO agent_clients (id, name, redirect_uris, workspace_id, created_at)
      SELECT unnest(${[granted, coded, oldest]}::uuid[]), 'Acme Agent', ARRAY[${CALLBACK}], w, now() - interval '9 days'
      FROM unnest(${[acme, lumen]}::uuid[]) AS w`.execute(db);
    await sql`INSERT INTO agent_clients (name, redirect_uris, workspace_id, created_at)
      SELECT 'Acme Agent', ARRAY[${CALLBACK}], ${scope}, now() - interval '1 day' FROM generate_series(1, 999)`.execute(
      db,
    );
    await sql`INSERT INTO agent_grants (agent_client_id, rights, resource, workspace_id, revoked_at)
      VALUES (${granted}, 'read', ${RESOURCE}, ${scope}, now())`.execute(db);
    const whole = new DbAgentConnections(db);
    const places = [makeCodePlace({ workspace: acme })];
    await whole.keepCode(
      makeAgentClient({ id: coded }),
      makeIssuedCode({ client: coded, connection: randomUUID(), places }),
    );
    const added = makeAgentClient({ id: randomUUID() });
    await new DbAgentAccess(db, scope).addClient(added);
    const rows = await clientsKept(db);
    const here = rows.filter(({ at }) => at === acme).map(({ id }) => id);
    const watched = [granted, coded, oldest, added.id].map((id) => here.includes(id));
    assert.deepEqual([here.length, watched, rows.length - here.length], [1002, [true, true, false, true], 3]);
  });
});

test('AC6: a client goes on asking to be let in once the workspace it registered in is gone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [store, whole] = [new DbAgentAccess(db, scopeFor(acme)), new DbAgentConnections(db)];
    const access = new AgentAccess({ store, whole, secrets: new NodeSecrets(), moment: new StoppedMoment() });
    const client = makeAgentClient({ id: randomUUID() });
    const places = [makeCodePlace({ workspace: lumen })];
    await whole.keepCode(client, makeIssuedCode({ client: client.id, connection: randomUUID(), places }));
    const ask = { responseType: 'code', clientId: client.id, redirectUri: CALLBACK, resource: RESOURCE };
    const asked = await access.check({ ...ask, challenge: 'c'.repeat(43), challengeMethod: 'S256' }, RESOURCE);
    assert.deepEqual(asked.client, client);
  });
});

/** A code allowed by this person (nobody unless given) kept, exchanged and its access token verified. */
async function exchanged(db: Parameters<Parameters<typeof withWorkspace>[0]>[0], person: GrantPerson | null = null) {
  const { tokens, store, whole, code, client } = await issued(db, person);
  const kept = await whole.code(new NodeSecrets().digest(code));
  const given = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
  return { store, kept, given, verified: await tokens.verify(given.access, RESOURCE) };
}

test('a code is kept with its expiry and becomes tokens that call for an hour, naming nobody', async () => {
  await withWorkspace(async (db) => {
    const { store, kept, given, verified } = await exchanged(db);
    const listed = (await store.connections()).map((connection) => connection.person);
    assert.deepEqual(
      [kept?.expiresAt, kept?.isUsed, given.scope, verified?.expiresAt, verified?.rights],
      [1_800_000_300, false, 'read propose', 1_800_003_600, 'propose'],
    );
    assert.deepEqual([kept?.places[0]?.person, verified?.grants[0]?.person, listed], [null, null, [null]]);
  });
});

test('a code allowed by a person starts a grant that names them, read back with its token and its connection', async () => {
  await withWorkspace(async (db) => {
    const { store, kept, verified } = await exchanged(db, makeGrantPerson());
    assert.deepEqual(
      [
        kept?.places[0]?.person,
        verified?.grants[0]?.person,
        (await store.connections()).map((connection) => connection.person),
      ],
      [makeGrantPerson(), makeGrantPerson(), [makeGrantPerson()]],
    );
  });
});

test('two exchanges of one code racing: one gets tokens, the other is refused and the grant revoked', async () => {
  await withWorkspace(async (db) => {
    const { tokens, code, client } = await issued(db);
    const ask = makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier });
    const results = await Promise.allSettled([tokens.exchange(ask), tokens.exchange(ask)]);
    const given = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value.access] : []));
    const verified = await Promise.all(given.map((access) => tokens.verify(access, RESOURCE)));
    assert.deepEqual([results.map((r) => r.status).sort(), verified], [['fulfilled', 'rejected'], [null]]);
  });
});

test('a refresh token turned over and sent again half a minute later revokes the grant, so the newer access token stops working', async () => {
  await withWorkspace(async (db) => {
    const { tokens, code, client, moment } = await issued(db);
    const first = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
    const refreshing = makeTokenAsk({
      clientId: client,
      code: undefined,
      verifier: undefined,
      refreshToken: first.refresh,
    });
    const next = await tokens.refresh(refreshing);
    const before = await tokens.verify(next.access, RESOURCE);
    moment.at += 30;
    await assert.rejects(tokens.refresh(refreshing), /The refresh token was used or revoked/u);
    assert.deepEqual([before?.client, await tokens.verify(next.access, RESOURCE)], [client, null]);
  });
});

test('a code redeemed a second time keeps nothing: neither its grant nor its tokens', async () => {
  await withWorkspace(async (db) => {
    const { whole, store, client } = await issued(db);
    const places = [makeCodePlace({ workspace: await copyWorkspaceId(db) })];
    await whole.keepCode(makeAgentClient({ id: client }), makeIssuedCode({ client, connection: client, places }));
    const [first, second] = [makeIssuedToken(1), makeIssuedToken(2)];
    const redeemed = [
      await whole.redeem('a'.repeat(64), 1_800_000_000, [first]),
      await whole.redeem('a'.repeat(64), 1_800_000_000, [second]),
    ];
    assert.deepEqual(
      [
        redeemed,
        (await store.connections()).length,
        (await whole.code('a'.repeat(64)))?.isUsed,
        await whole.token(second.digest, 1_800_000_000),
      ],
      [[['read'], []], 1, true, null],
    );
  });
});

test('a refresh token turns once its next one was used no more, and an access token never; a refused turn keeps no new token', async () => {
  await withWorkspace(async (db) => {
    const { tokens, whole, code, client } = await issued(db);
    const secrets = new NodeSecrets();
    const given = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
    const next = [1, 2, 3].map((n) => makeIssuedToken(n, { kind: 'refresh' }));
    const at = 1_800_000_000;
    const turned = [
      await whole.rotate(secrets.digest(given.access), next.slice(0, 1), at),
      await whole.rotate(secrets.digest(given.refresh), next.slice(1, 2), at),
    ];
    await whole.arrived(makeIssuedToken(2).digest, at);
    const turns = [...turned, await whole.rotate(secrets.digest(given.refresh), next.slice(2), at + 30)];
    const kept = await Promise.all(next.map(async ({ digest }) => (await whole.token(digest, at))?.grants.length));
    assert.deepEqual(
      [turns, kept],
      [
        [[], ['propose'], []],
        [undefined, 1, undefined],
      ],
    );
  });
});

/** The Acme Agent's grant as the connections list it: allowed by nobody, used once, with the rights to propose. */
function makeListedGrant(grant: string): Connection {
  return makeConnection({ grant, lastUsedAt: 1_800_000_000, rights: 'propose' });
}

test('a connected client is listed, used, given other rights and disconnected; a revoked or unknown grant changes nothing', async () => {
  await withWorkspace(async (db) => {
    const { tokens, store, code, client } = await issued(db);
    const given = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
    const grant = (await tokens.verify(given.access, RESOURCE))?.grants[0]?.id ?? '';
    await tokens.called({ id: grant, workspace: await copyWorkspaceId(db) });
    const listed = await store.connections();
    const changed = [await store.setRights(grant, 'read'), await store.setRights('client-9', 'read')];
    const rights = (await tokens.verify(given.access, RESOURCE))?.rights;
    const revoked = [
      await store.revokeGrant(grant),
      await store.revokeGrant(grant),
      await store.setRights(grant, 'propose'),
    ];
    assert.deepEqual(
      [listed, changed, rights, revoked, await store.connections(), await tokens.verify(given.access, RESOURCE)],
      [[makeListedGrant(grant)], [true, false], 'read', [true, false, false], [], null],
    );
  });
});

test('the schema keeps codes as SHA-256 in hex only', async () => {
  await withWorkspace(async (db) => {
    const { whole, client } = await issued(db);
    const places = [makeCodePlace({ workspace: await copyWorkspaceId(db) })];
    const code = makeIssuedCode({ digest: 'secret', client, connection: client, places });
    await assert.rejects(whole.keepCode(makeAgentClient({ id: client }), code), /agent_codes_digest_check/u);
  });
});

test('AC2: the connections are read in the same number of queries for one client and for twenty', async () => {
  await withWorkspace(async (db) => {
    const read = (): Promise<number> =>
      queriesOf(db, (counting) => new DbAgentAccess(counting, COPY_WORKSPACE).connections());
    await exchanged(db);
    const one = await read();
    for (let n = 2; n <= 20; n += 1) await exchanged(db);
    assert.deepEqual([one, await read()], [1, 1]);
  });
});
