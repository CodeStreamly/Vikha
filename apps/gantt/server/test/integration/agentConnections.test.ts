// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One connection of an AI client over two workspaces on a real PostgreSQL: started, renewed, used and ended, each
 * workspace with its own rights and person, its rows leaving with it alone.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { z } from 'zod';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeCodePlace } from '../access.ts';
import { makeGrantPerson, makeIssuedToken } from '../factories.ts';
import { makeKey } from '../workspaces.ts';
import { withMigrated } from './databases.ts';
import { digestOf, inBoth, makeOmar, NOW } from './letIn.ts';

test('AC2: one code starts a grant in each workspace with its own rights, and one token works in all of them', async () => {
  await withMigrated(async (db) => {
    const { client, connection, acme, lumen } = await inBoth(db);
    const token = await client.whole.token(digestOf(1), NOW);
    assert.deepEqual(
      [token?.connection, new Map(token?.grants.map((grant) => [grant.workspace, grant.rights]))],
      [
        connection,
        new Map([
          [acme, 'propose'],
          [lumen, 'read'],
        ]),
      ],
    );
    assert.deepEqual(await client.stands(), ['Acme propose Dana', 'Lumen Works read Dana']);
  });
});

test('AC5: a second code takes the client out of the workspace it leaves, and the tokens it had are over', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    const person = makeGrantPerson();
    await client.into(
      [
        makeCodePlace({ workspace: acme, rights: null, person }),
        makeCodePlace({ workspace: lumen, rights: 'propose', person }),
      ],
      3,
    );
    assert.deepEqual(
      [await client.stands(), await client.worksIn(1), await client.worksIn(3)],
      [['Lumen Works propose Dana'], 0, 1],
    );
  });
});

test('a code of one person ends nothing the same client has by another', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    await client.into([makeCodePlace({ workspace: acme, person: makeOmar() })], 3);
    assert.deepEqual(await client.stands(), ['Acme propose Dana', 'Acme read Omar', 'Lumen Works read Dana']);
  });
});

test('a refresh token turns over the whole connection, once its next token called only within half a minute, and these work in every workspace', async () => {
  await withMigrated(async (db) => {
    const { client } = await inBoth(db);
    const first = await client.whole.rotate(digestOf(2), [makeIssuedToken(3)], NOW);
    await client.whole.arrived(digestOf(3), NOW + 1);
    const turns = [
      first,
      await client.whole.rotate(digestOf(2), [makeIssuedToken(4)], NOW + 29),
      await client.whole.rotate(digestOf(2), [makeIssuedToken(5)], NOW + 30),
    ];
    const both = ['propose', 'read'];
    assert.deepEqual(
      [
        turns.map((rights) => rights.toSorted()),
        await Promise.all([3, 4, 5].map((n) => client.worksIn(n))),
        [await client.worksIn(2, NOW + 29), await client.worksIn(2, NOW + 30)],
      ],
      [
        [both, both, []],
        [2, 2, null],
        [2, 0],
      ],
    );
  });
});

test('AC6: disconnected in one workspace the client works on in the other, and its refresh token renews it there alone', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    const store = new DbAgentAccess(db, scopeFor(acme));
    await store.revokeGrant((await store.connections())[0]?.grant ?? '');
    assert.deepEqual(
      [
        await client.worksIn(1),
        await client.whole.rotate(digestOf(2), [makeIssuedToken(3)], NOW),
        await client.stands(),
      ],
      [1, ['read'], ['Lumen Works read Dana']],
    );
  });
});

test('AC6: a workspace changes and ends only a connection of its own: by the id of another’s nothing is changed', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    const [ours, theirs] = [acme, lumen].map((id) => new DbAgentAccess(db, scopeFor(id)));
    const grant = (await theirs?.connections())?.[0]?.grant ?? '';
    const told = [await ours?.setRights(grant, 'propose'), await ours?.revokeGrant(grant)];
    const stands = [await client.stands(), await client.worksIn(1)];
    assert.deepEqual(
      [told, stands, await theirs?.setRights(grant, 'propose')],
      [[false, false], [['Acme propose Dana', 'Lumen Works read Dana'], 2], true],
    );
  });
});

test('AC6: a workspace deleted takes only its own rows of the connection', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    assert.deepEqual([await client.stands(), await client.worksIn(1)], [['Lumen Works read Dana'], 1]);
  });
});

test('ended, the connection works nowhere, and the same client’s other one goes on', async () => {
  await withMigrated(async (db) => {
    const { client, connection, acme } = await inBoth(db);
    await client.into([makeCodePlace({ workspace: acme, person: makeOmar() })], 3);
    await client.whole.end(connection);
    assert.deepEqual([await client.stands(), await client.worksIn(1)], [['Acme read Omar'], 0]);
  });
});

test('a call is marked in the one workspace it was made in', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    const grants = await client.whole.ofClient(client.client.id);
    const [one] = grants.filter((grant) => grant.workspace === lumen);
    assert.ok(one !== undefined);
    await client.whole.used(one, NOW + 60);
    const used = async (id: string) => (await new DbAgentAccess(db, scopeFor(id)).connections())[0]?.lastUsedAt;
    assert.deepEqual([await used(acme), await used(lumen)], [null, NOW + 60]);
  });
});

test('a second call within a minute leaves the grant’s row as it was, and one some minutes later moves it', async () => {
  await withMigrated(async (db) => {
    const { client, lumen } = await inBoth(db);
    const one = (await client.whole.ofClient(client.client.id)).find((grant) => grant.workspace === lumen);
    assert.ok(one !== undefined);
    const markedAt = async (at: number): Promise<{ readonly version: string; readonly used: number } | undefined> => {
      await client.whole.used(one, at);
      const { rows } = await sql<{ version: string; used: number }>`SELECT xmin::text AS version,
        extract(epoch FROM last_used_at)::float8 AS used FROM agent_grants WHERE id = ${one.id}::uuid`.execute(db);
      return rows[0];
    };
    const [first, again, later] = [await markedAt(NOW), await markedAt(NOW + 59), await markedAt(NOW + 180)];
    assert.deepEqual([first?.used, again, later?.used], [NOW, first, NOW + 180]);
    assert.notEqual(later?.version, first?.version);
  });
});

test('the grants beside one are those of its connection, and of no other', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    const other = await client.into([makeCodePlace({ workspace: acme, person: makeOmar() })], 3);
    const all = await client.whole.ofClient(client.client.id);
    const [theirs] = all.filter((grant) => grant.connection === other);
    const beside = await client.whole.beside([theirs?.id ?? '']);
    assert.deepEqual([all.length, beside], [3, [theirs]]);
  });
});

test('AC5: the clients a person let in to a workspace are found with every workspace they work in, and nobody else’s', async () => {
  await withMigrated(async (db) => {
    const { client, connection, acme, lumen } = await inBoth(db);
    await client.into([makeCodePlace({ workspace: acme, person: makeOmar() })], 3);
    const { email } = makeGrantPerson();
    const found = async (...people: { workspace: string; email: string }[]): Promise<unknown> =>
      (await client.whole.letInBy(people)).map((one) => [one.connection, one.workspace, one.name, one.lastUsedAt]);
    const both = [
      [connection, acme, client.client.name, null],
      [connection, lumen, client.client.name, null],
    ].sort();
    const [theirs, omars] = [
      await found({ workspace: lumen, email }),
      await found({ workspace: lumen, email: makeOmar().email }),
    ];
    assert.deepEqual([z.array(z.array(z.string().nullable())).parse(theirs).sort(), omars], [both, []]);
  });
});

test('a grant that ended proves no client, while the one beside it still does', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    const store = new DbAgentAccess(db, scopeFor(acme));
    await store.revokeGrant((await store.connections())[0]?.grant ?? '');
    const { email } = makeGrantPerson();
    const [left, stays] = [
      await client.whole.letInBy([{ workspace: acme, email }]),
      await client.whole.letInBy([{ workspace: lumen, email }]),
    ];
    assert.deepEqual([left, stays.map(({ workspace }) => workspace)], [[], [lumen]]);
  });
});

test('no grant is beside one whose id is none of the copy’s', async () => {
  await withMigrated(async (db) => {
    const { client } = await inBoth(db);
    assert.deepEqual(await client.whole.beside(['client-9']), []);
  });
});
