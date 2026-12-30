// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations on a real PostgreSQL: one is kept by its token's digest with its member invited, joining uses it up
 * and lets the member in at once, of two joins at once one gets in, and a replaced, expired or left one lets in nobody;
 * the open ones wait for their address, which joins with one as with its link (#388).
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { seatOf } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { digestOf, makeKeptInvitation, makeSentInvitation } from '../inviting.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';

/** The second the invitations here run out at. */
const ENDS = 2_000_000_000;

/** Omar's row: his state, who changed it last, and whether each of its moments is set. */
async function omarIn(db: Kysely<Database>, workspace: string): Promise<unknown> {
  const { rows } =
    await sql`SELECT state, changed_by, invited_at IS NOT NULL AS invited, joined_at IS NOT NULL AS joined
    FROM workspace_members WHERE workspace_id = ${workspace}::uuid AND email = ${makeEmail('omar')}`.execute(db);
  return rows;
}

/** Run over a database with two workspaces, Omar invited into the first with the token `one`. */
function withInvited(
  body: (at: { db: Kysely<Database>; store: DbInvitations; ids: readonly [string, string] }) => Promise<void>,
): Promise<void> {
  return withMigrated(async (db) => {
    const ids = await twoWorkspaces(db);
    const store = new DbInvitations(db);
    await store.send(ids[0], makeSentInvitation('one'));
    await body({ db, store, ids });
  });
}

test('AC1: an invitation is kept by its digest, its member invited, and in no other workspace', async () => {
  await withInvited(async ({ db, store, ids }) => {
    const { rows } = await sql<{ name: string }>`SELECT name FROM workspaces WHERE id = ${ids[0]}::uuid`.execute(db);
    const workspace = { id: ids[0], name: rows[0]?.name ?? '' };
    assert.deepEqual(
      await store.withDigest(digestOf('one')),
      makeKeptInvitation({ workspace, role: 'finance', expiresAt: ENDS }),
    );
    assert.deepEqual(
      [await omarIn(db, ids[0]), await omarIn(db, ids[1]), await store.withDigest(digestOf('two'))],
      [[{ state: 'invited', changed_by: makeEmail(), invited: true, joined: false }], [], null],
    );
  });
});

test('AC3: joining uses the invitation up and lets its member in', async () => {
  await withInvited(async ({ db, store, ids }) => {
    assert.equal(await store.redeem(digestOf('one'), ENDS - 1), true);
    const kept = await store.withDigest(digestOf('one'));
    assert.deepEqual([kept?.isUsed, kept?.state, kept?.role], [true, 'active', 'finance']);
    assert.deepEqual(await omarIn(db, ids[0]), [
      { state: 'active', changed_by: makeEmail('omar'), invited: true, joined: true },
    ]);
    const notes = await db
      .selectFrom('workspace_members')
      .select('change_note')
      .where('email', '=', makeEmail('omar'))
      .execute();
    assert.deepEqual(notes, [{ change_note: 'Joined by an invitation' }]);
  });
});

test('AC4: of eight joins with one link at once, one gets in', async () => {
  await withInvited(async ({ store }) => {
    const all = await Promise.all(Array.from({ length: 8 }, () => store.redeem(digestOf('one'), ENDS - 1)));
    assert.deepEqual(
      all.filter((isIn) => isIn),
      [true],
    );
  });
});

test('AC5: an invitation at its last second, or none at all, lets nobody in and changes nothing', async () => {
  await withInvited(async ({ db, store, ids }) => {
    assert.deepEqual(
      [await store.redeem(digestOf('one'), ENDS), await store.redeem(digestOf('two'), ENDS - 1)],
      [false, false],
    );
    assert.deepEqual(await omarIn(db, ids[0]), [
      { state: 'invited', changed_by: makeEmail(), invited: true, joined: false },
    ]);
  });
});

test('AC5: a newer invitation takes the place of the one before, and only it lets the person in', async () => {
  await withInvited(async ({ store, ids }) => {
    await store.send(ids[0], makeSentInvitation('two'));
    assert.equal((await store.withDigest(digestOf('one')))?.isWithdrawn, true);
    assert.deepEqual(
      [await store.redeem(digestOf('one'), ENDS - 1), await store.redeem(digestOf('two'), ENDS - 1)],
      [false, true],
    );
  });
});

test('AC5: a newer invitation sent while the older is joined with leaves one of the two standing', async () => {
  await withInvited(async ({ store, ids }) => {
    const [joined, sent] = await Promise.allSettled([
      store.redeem(digestOf('one'), ENDS - 1),
      store.send(ids[0], makeSentInvitation('two')),
    ]);
    assert.notEqual(joined.status === 'fulfilled' && joined.value, sent.status === 'fulfilled');
  });
});

test('AC5: a person marked as left does not come in with the link they had', async () => {
  await withInvited(async ({ db, store, ids }) => {
    const left = workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance', state: 'left' });
    await new DbMembers(db, assert.fail).change(ids[0], seatOf({ member: left, by: makeEmail(), note: '' }));
    assert.equal(await store.redeem(digestOf('one'), ENDS - 1), false);
  });
});

test('AC7: somebody in the workspace is not invited: nothing is kept, and they stay in', async () => {
  await withInvited(async ({ db, store, ids }) => {
    await store.redeem(digestOf('one'), ENDS - 1);
    await assert.rejects(store.send(ids[0], makeSentInvitation('two')), /in already/);
    assert.equal(await store.withDigest(digestOf('two')), null);
    assert.partialDeepStrictEqual(await omarIn(db, ids[0]), [{ state: 'active' }]);
  });
});

test('AC3: an open invitation waits for its address alone, with the workspace, its icon and who sent it', async () => {
  await withInvited(async ({ db, store, ids }) => {
    const logo = 'data:image/png;base64,QQ==';
    await sql`UPDATE workspaces SET settings = settings || ${JSON.stringify({ logo })}::jsonb
      WHERE id = ${ids[0]}::uuid`.execute(db);
    const name = (await store.withDigest(digestOf('one')))?.workspace.name ?? '';
    const waiting = { workspace: { id: ids[0], name }, logo, by: 'Dana', email: makeEmail('omar') };
    assert.deepEqual(await store.openTo(makeEmail('omar'), ENDS - 1), [waiting]);
    assert.deepEqual(await store.openTo(makeEmail('lina'), ENDS - 1), []);
  });
});

test('AC3: an address invited into two workspaces has both waiting, the last sent first, until it joins', async () => {
  await withInvited(async ({ store, ids }) => {
    await store.send(ids[1], makeSentInvitation('two'));
    const waiting = async (): Promise<string[]> =>
      (await store.openTo(makeEmail('omar'), ENDS - 1)).map(({ workspace }) => workspace.id);
    const both = await waiting();
    await store.redeemOpen(ids[1], makeEmail('omar'), ENDS - 1);
    assert.deepEqual([both, await waiting()], [[ids[1], ids[0]], [ids[0]]]);
  });
});

test('AC3: an invitation at its last second, and one whose person is marked as left, wait for nobody', async () => {
  await withInvited(async ({ db, store, ids }) => {
    const atItsEnd = await store.openTo(makeEmail('omar'), ENDS);
    const left = workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance', state: 'left' });
    await new DbMembers(db, assert.fail).change(ids[0], seatOf({ member: left, by: makeEmail(), note: '' }));
    assert.deepEqual([atItsEnd, await store.openTo(makeEmail('omar'), ENDS - 1)], [[], []]);
  });
});

test('AC3: joining by the address uses the invitation up and lets its member in, in that workspace alone', async () => {
  await withInvited(async ({ db, store, ids }) => {
    await store.send(ids[1], makeSentInvitation('two'));
    assert.equal(await store.redeemOpen(ids[0], makeEmail('omar'), ENDS - 1), true);
    assert.deepEqual(
      [
        (await store.lastTo(ids[0], makeEmail('omar')))?.isUsed,
        (await store.lastTo(ids[1], makeEmail('omar')))?.isUsed,
      ],
      [true, false],
    );
    assert.partialDeepStrictEqual(await omarIn(db, ids[0]), [{ state: 'active', changed_by: makeEmail('omar') }]);
    assert.partialDeepStrictEqual(await omarIn(db, ids[1]), [{ state: 'invited' }]);
  });
});

test('AC3: of four accepts by the address and four joins with the link at once, one gets in', async () => {
  await withInvited(async ({ store, ids }) => {
    const accepts = Array.from({ length: 4 }, () => store.redeemOpen(ids[0], makeEmail('omar'), ENDS - 1));
    const joins = Array.from({ length: 4 }, () => store.redeem(digestOf('one'), ENDS - 1));
    const all = await Promise.all([...accepts, ...joins]);
    assert.equal(all.filter((isIn) => isIn).length, 1);
  });
});

test('AC3: no other address, workspace, second or word for a workspace uses the invitation up', async () => {
  await withInvited(async ({ db, store, ids }) => {
    const refused = await Promise.all([
      store.redeemOpen(ids[0], makeEmail('lina'), ENDS - 1),
      store.redeemOpen(ids[1], makeEmail('omar'), ENDS - 1),
      store.redeemOpen(ids[0], makeEmail('omar'), ENDS),
      store.redeemOpen('acme', makeEmail('omar'), ENDS - 1),
    ]);
    assert.deepEqual([refused, await store.lastTo('acme', makeEmail('omar'))], [[false, false, false, false], null]);
    assert.partialDeepStrictEqual(await omarIn(db, ids[0]), [{ state: 'invited' }]);
  });
});

test('AC3: the last invitation to an address is the newer of two, the older withdrawn', async () => {
  await withInvited(async ({ store, ids }) => {
    await store.send(ids[0], { ...makeSentInvitation('two'), byName: 'Nadia' });
    const last = await store.lastTo(ids[0], makeEmail('omar'));
    assert.deepEqual([last?.by, last?.isWithdrawn], ['Nadia', false]);
  });
});
