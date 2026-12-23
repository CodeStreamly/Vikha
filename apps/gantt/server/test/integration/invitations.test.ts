// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invitations on a real PostgreSQL: one is kept by its token's digest with its member invited, joining uses it up
 * and lets the member in at once, of two joins at once one gets in, and a replaced, expired or left one lets in nobody.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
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
    assert.equal(await store.send(ids[0], makeSentInvitation('one')), true);
    await body({ db, store, ids });
  });
}

test('AC1: an invitation is kept by its digest with its member invited, and another workspace has no part in it', async () => {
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
    const [isIn, isSent] = await Promise.all([
      store.redeem(digestOf('one'), ENDS - 1),
      store.send(ids[0], makeSentInvitation('two')),
    ]);
    assert.notEqual(isIn, isSent);
  });
});

test('AC5: a person marked as left does not come in with the link they had', async () => {
  await withInvited(async ({ db, store, ids }) => {
    const left = workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance', state: 'left' });
    await new DbMembers(db).keep(ids[0], { member: left, by: makeEmail(), note: '' });
    assert.equal(await store.redeem(digestOf('one'), ENDS - 1), false);
  });
});

test('AC7: somebody in the workspace is not invited: nothing is kept, and they stay in', async () => {
  await withInvited(async ({ db, store, ids }) => {
    await store.redeem(digestOf('one'), ENDS - 1);
    assert.deepEqual(
      [await store.send(ids[0], makeSentInvitation('two')), await store.withDigest(digestOf('two'))],
      [false, null],
    );
    assert.partialDeepStrictEqual(await omarIn(db, ids[0]), [{ state: 'active' }]);
  });
});
