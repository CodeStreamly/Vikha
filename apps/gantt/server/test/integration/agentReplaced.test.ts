// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What ends an AI client's access on a real PostgreSQL ends it whole: a sign-in anew keeps one connection of the people who
 * signed in, a person's end outlives a code that waits, and one who leaves a workspace takes their clients out of it.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { DbAgentAccess } from '../../src/infrastructure/database/access.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { seatOf } from '../memoryMembers.ts';
import { makeCodePlace } from '../access.ts';
import { makeEmail, makeIssuedToken } from '../factories.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';
import { dana, digestOf, inBoth, LetIn, makeOmar, NOW, tokensOf } from './letIn.ts';

test('AC5: signed in anew for one workspace, the client goes on in the others by its new tokens alone', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    const connection = await client.into([dana(acme)], 3);
    const works = [await client.worksIn(1), await client.worksIn(3), await client.stands()];
    const since = (await client.whole.ofClient(client.client.id)).map(({ connectedAt }) => connectedAt);
    await client.whole.end(connection);
    assert.deepEqual(
      [works, since, await client.stands()],
      [[0, 2, ['Acme read Dana', 'Lumen Works read Dana']], [NOW, NOW], []],
    );
  });
});

test('signed in anew by Dana alone, the client works by its new tokens where Dana let it in, and where Omar did by the old', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const client = new LetIn(db);
    await client.into([dana(acme), makeCodePlace({ workspace: lumen, person: makeOmar() })], 1);
    await client.into([dana(acme)], 3);
    const opened = async (n: number) =>
      (await client.whole.token(digestOf(n), NOW))?.grants.map(({ workspace, person }) => [workspace, person?.name]);
    assert.deepEqual(
      [await opened(3), await opened(1), await client.stands()],
      [[[acme, 'Dana']], [[lumen, 'Omar']], ['Acme read Dana', 'Lumen Works read Omar']],
    );
  });
});

test('AC5: signed in at a workspace’s own address, the client keeps the tokens it has for the copy’s', async () => {
  await withMigrated(async (db) => {
    const { client, acme } = await inBoth(db);
    await client.into([dana(acme)], 3, 'https://acme.vikha.local/mcp');
    assert.deepEqual([await client.worksIn(1), await client.worksIn(3)], [1, 1]);
  });
});

test('AC6: disconnected by the person, the client is brought back by no code that waited; ended for a secret sent twice, it may be', async () => {
  await withMigrated(async (db) => {
    const { client, connection, acme, lumen } = await inBoth(db);
    const code = await client.asked([dana(acme), dana(lumen)]);
    await client.whole.end(connection);
    const kept = (await client.whole.code(code.digest))?.places.length;
    const again = await client.into([dana(acme)], 3);
    await client.whole.disconnect(again);
    const given = await client.whole.redeem(code.digest, NOW, tokensOf(5));
    assert.deepEqual([kept, given, await client.stands()], [2, [], []]);
  });
});

test('AC6: disconnected everywhere, the client keeps the codes another person gave it, and another client keeps its own', async () => {
  await withMigrated(async (db) => {
    const { client, connection, acme, lumen } = await inBoth(db);
    const other = new LetIn(db, 'd');
    const codes = [
      await client.asked([makeCodePlace({ workspace: acme, person: makeOmar() })]),
      await other.asked([dana(lumen)]),
    ];
    await client.whole.disconnect(connection);
    const kept = await Promise.all(codes.map(async ({ digest }) => (await client.whole.code(digest))?.places.length));
    assert.deepEqual(kept, [1, 1]);
  });
});

test('AC6: disconnected in one workspace’s Settings, the client is let in there by no code of the same person', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    const code = await client.asked([dana(acme), dana(lumen)]);
    const omars = await client.asked([makeCodePlace({ workspace: acme, person: makeOmar() })]);
    const store = new DbAgentAccess(db, scopeFor(acme));
    await store.revokeGrant((await store.connections())[0]?.grant ?? '');
    const places = async (digest: string) => (await client.whole.code(digest))?.places.map((one) => one.workspace);
    assert.deepEqual([await places(code.digest), await places(omars.digest)], [[lumen], [acme]]);
  });
});

test('AC6: a code that lets the client in nowhere any more takes it out of nothing', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    const code = await client.asked([dana(acme), { ...dana(lumen), rights: null }]);
    const store = new DbAgentAccess(db, scopeFor(acme));
    await store.revokeGrant((await store.connections())[0]?.grant ?? '');
    const given = await client.whole.redeem(code.digest, NOW, tokensOf(5));
    assert.deepEqual([given, await client.stands()], [[], ['Lumen Works read Dana']]);
  });
});

test('AC6, AC7: one who left a workspace and joined again finds no client there; those of others stay', async () => {
  await withMigrated(async (db) => {
    const { client, acme, lumen } = await inBoth(db);
    await client.into([makeCodePlace({ workspace: lumen, person: makeOmar() })], 5);
    const code = await client.asked([dana(acme), dana(lumen)]);
    const members = new DbMembers(db, assert.fail);
    const member = { email: makeEmail(), person: null, role: 'member', state: 'left' } as const;
    const change = { by: makeEmail('nadia'), note: '' };
    await members.change(lumen, seatOf({ ...change, member: workspaceMember(member) }));
    await client.whole.rotate(digestOf(2), [makeIssuedToken(3)], NOW);
    await members.change(lumen, seatOf({ ...change, member: workspaceMember({ ...member, state: 'active' }) }));
    assert.deepEqual(
      [await client.worksIn(3), await client.stands(), (await client.whole.code(code.digest))?.places.length],
      [1, ['Acme propose Dana', 'Lumen Works read Omar'], 1],
    );
  });
});
