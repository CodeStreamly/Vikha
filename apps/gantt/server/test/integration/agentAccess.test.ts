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
import { test } from 'vitest';
import { AgentAccess } from '../../src/application/access.ts';
import { TokenService } from '../../src/application/tokens.ts';
import type { Connection, Grant, GrantPerson, IssuedToken } from '../../src/domain/access.ts';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { NodeSecrets } from '../../src/infrastructure/secrets.ts';
import { StoppedMoment } from '../access.ts';
import {
  CALLBACK,
  makeAuthorizationAsk,
  makeGrant,
  makeGrantPerson,
  makeIssuedCode,
  makeRegistration,
  makeTokenAsk,
  RESOURCE,
} from '../factories.ts';
import { queriesOf, withWorkspace } from './databases.ts';
import { COPY_WORKSPACE } from '../../src/infrastructure/database/queries.ts';

/** RFC 7636 Appendix B's verifier and its S256 challenge. */
const PAIR = {
  verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
  challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
};

/** The use cases over the database, a client registered and a code issued for it: the code and the client's id. */
async function issued(
  db: Parameters<Parameters<typeof withWorkspace>[0]>[0],
  person: GrantPerson | null = null,
): Promise<{
  readonly tokens: TokenService;
  readonly store: DbAgentAccess;
  readonly code: string;
  readonly client: string;
}> {
  const parts = {
    store: new DbAgentAccess(db, COPY_WORKSPACE),
    secrets: new NodeSecrets(),
    moment: new StoppedMoment(),
  };
  const access = new AgentAccess(parts);
  const client = (await access.register(makeRegistration())).id;
  const asked = await access.check(makeAuthorizationAsk({ clientId: client, challenge: PAIR.challenge }), RESOURCE);
  const code = new URL(await access.allow(asked, 'propose', person)).searchParams.get('code') ?? '';
  return { tokens: new TokenService(parts), store: parts.store, code, client };
}

test('a registered client is read back with its name and redirect URIs; an id that is no UUID, or of no client, finds none, and so does an unknown code', async () => {
  await withWorkspace(async (db) => {
    const store = new DbAgentAccess(db, COPY_WORKSPACE);
    const client = await new AgentAccess({ store, secrets: new NodeSecrets(), moment: new StoppedMoment() }).register(
      makeRegistration({ redirectUris: [CALLBACK, 'https://agent.acme.example/cb'] }),
    );
    assert.deepEqual(
      [
        await store.client(client.id),
        await store.client(client.id.toUpperCase()),
        await store.client('client-1'),
        await store.client(`0${client.id}`),
        await store.client(`${client.id}0`),
        await store.client(client.id.replace(/^.{8}/u, '00000000')),
        await store.code('b'.repeat(64)),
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

/** A code allowed by this person (nobody unless given) kept, exchanged and its access token verified. */
async function exchanged(db: Parameters<Parameters<typeof withWorkspace>[0]>[0], person: GrantPerson | null = null) {
  const { tokens, store, code, client } = await issued(db, person);
  const kept = await store.code(new NodeSecrets().digest(code));
  const given = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
  return { store, kept, given, verified: await tokens.verify(given.access, RESOURCE) };
}

test('a code is kept with its expiry and becomes tokens that call for an hour, naming nobody', async () => {
  await withWorkspace(async (db) => {
    const { store, kept, given, verified } = await exchanged(db);
    const listed = (await store.connections()).map((connection) => connection.person);
    assert.deepEqual(
      [kept?.expiresAt, kept?.grant, given.scope, verified?.expiresAt, verified?.grant.rights],
      [1_800_000_300, null, 'read propose', 1_800_003_600, 'propose'],
    );
    assert.deepEqual([kept?.person, verified?.grant.person, listed], [null, null, [null]]);
  });
});

test('a code allowed by a person starts a grant that names them, read back with its token and its connection', async () => {
  await withWorkspace(async (db) => {
    const { store, kept, verified } = await exchanged(db, makeGrantPerson());
    assert.deepEqual(
      [kept?.person, verified?.grant.person, (await store.connections()).map((connection) => connection.person)],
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

test('a refresh token turns once; sent again it revokes the grant, so the newer access token stops working', async () => {
  await withWorkspace(async (db) => {
    const { tokens, code, client } = await issued(db);
    const first = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
    const refreshing = makeTokenAsk({
      clientId: client,
      code: undefined,
      verifier: undefined,
      refreshToken: first.refresh,
    });
    const next = await tokens.refresh(refreshing);
    const before = await tokens.verify(next.access, RESOURCE);
    await assert.rejects(tokens.refresh(refreshing), /The refresh token was used or revoked/u);
    assert.deepEqual([before?.grant.client, await tokens.verify(next.access, RESOURCE)], [client, null]);
  });
});

test('a code redeemed a second time keeps nothing: neither its grant nor its tokens', async () => {
  await withWorkspace(async (db) => {
    const store = new DbAgentAccess(db, COPY_WORKSPACE);
    const { client } = await issued(db);
    const secrets = new NodeSecrets();
    await store.keepCode(makeIssuedCode({ client }));
    const grant = (id: string): Grant => makeGrant({ id, client, connectedAt: 1 });
    const token = (digest: string, id: string): IssuedToken => ({ digest, grant: id, kind: 'access', expiresAt: 1 });
    const [first, second] = [secrets.id(), secrets.id()];
    const redeemed = [
      await store.redeem('a'.repeat(64), grant(first), [token('b'.repeat(64), first)]),
      await store.redeem('a'.repeat(64), grant(second), [token('c'.repeat(64), second)]),
    ];
    const grants = await db.selectFrom('agent_grants').select('id').where('id', 'in', [first, second]).execute();
    assert.deepEqual(
      [
        redeemed,
        grants.map((row) => row.id),
        (await store.code('a'.repeat(64)))?.grant,
        await store.token('c'.repeat(64)),
      ],
      [[true, false], [first], first, null],
    );
  });
});

test('a refresh token turns once and an access token never; a refused turn keeps no new token', async () => {
  await withWorkspace(async (db) => {
    const { tokens, store, code, client } = await issued(db);
    const secrets = new NodeSecrets();
    const given = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
    const grant = (await store.token(secrets.digest(given.refresh)))?.grant.id ?? '';
    const next = (digest: string): IssuedToken[] => [{ digest, grant, kind: 'refresh', expiresAt: 1_900_000_000 }];
    const turns = [
      await store.rotate(secrets.digest(given.access), next('d'.repeat(64))),
      await store.rotate(secrets.digest(given.refresh), next('e'.repeat(64))),
      await store.rotate(secrets.digest(given.refresh), next('f'.repeat(64))),
    ];
    const kept = await Promise.all(['d', 'e', 'f'].map(async (c) => (await store.token(c.repeat(64)))?.isRevoked));
    assert.deepEqual(
      [turns, kept],
      [
        [false, true, false],
        [undefined, false, undefined],
      ],
    );
  });
});

/** The Acme Agent's grant as the connections list it: allowed by nobody, used once, with the rights to propose. */
function makeListedGrant(grant: string): Connection {
  return {
    grant,
    name: 'Acme Agent',
    connectedAt: 1_800_000_000,
    lastUsedAt: 1_800_000_000,
    rights: 'propose',
    person: null,
  };
}

test('a connected client is listed, used, given other rights and disconnected; a revoked or unknown grant changes nothing', async () => {
  await withWorkspace(async (db) => {
    const { tokens, store, code, client } = await issued(db);
    const given = await tokens.exchange(makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier }));
    const grant = (await tokens.verify(given.access, RESOURCE))?.grant.id ?? '';
    const listed = await store.connections();
    const changed = [await store.setRights(grant, 'read'), await store.setRights('client-9', 'read')];
    const rights = (await tokens.verify(given.access, RESOURCE))?.grant.rights;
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
    const { store, client } = await issued(db);
    await assert.rejects(store.keepCode(makeIssuedCode({ digest: 'secret', client })), /agent_codes_digest_check/u);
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
