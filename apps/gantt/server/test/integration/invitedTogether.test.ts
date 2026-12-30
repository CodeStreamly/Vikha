// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Several people of one workspace on a real PostgreSQL, one of them invited: an invitation is read, used up and
 * replaced for its own person alone, and a join waits for a change of the same person that is on its way (#388).
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { test } from 'vitest';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { makeEmail } from '../factories.ts';
import { digestOf, makeInvitee, makeSentInvitation } from '../inviting.ts';
import { seatOf } from '../memoryMembers.ts';
import { twoWorkspaces, withMigrated } from './databases.ts';
import { untilWaiting } from './waiting.ts';

/** A second before the invitations here run out. */
const NOW = 1_999_999_999;

/** Acme with Omar invited by the token `one` and Lina by the token `two`, as they are kept. */
interface Invited {
  readonly db: Kysely<Database>;
  readonly store: DbInvitations;
  readonly acme: string;
}

/** Run over Acme with Omar and Lina invited. */
function withBoth(body: (at: Invited) => Promise<void>): Promise<void> {
  return withMigrated(async (db) => {
    const [acme] = await twoWorkspaces(db);
    const store = new DbInvitations(db);
    await store.send(acme, makeSentInvitation('one'));
    await store.send(acme, makeSentInvitation('two', makeInvitee({ email: makeEmail('lina'), name: 'Lina Cole' })));
    await body({ db, store, acme });
  });
}

/** Keep this person as one who left Acme, with a role of their own. */
async function left({ db, acme }: Invited, name: string): Promise<void> {
  const member = workspaceMember({ email: makeEmail(name), person: null, role: 'client', state: 'left' });
  await new DbMembers(db, assert.fail).change(acme, seatOf({ member, by: makeEmail(), note: 'Moved on' }));
}

/** Everybody kept in Acme but Omar, with who changed them last and why. */
function others({ db }: Invited): Promise<unknown[]> {
  return db
    .selectFrom('workspace_members')
    .select(['email', 'state', 'joined_at', 'changed_by', 'change_note', 'updated_at'])
    .where('email', '<>', makeEmail('omar'))
    .orderBy('email')
    .execute();
}

/** The two ways Omar joins Acme: with the link, and by his address. */
const JOINS: readonly (readonly [string, (at: Invited) => Promise<boolean>])[] = [
  ['with the link', ({ store }) => store.redeem(digestOf('one'), NOW)],
  ['by the address', ({ store, acme }) => store.redeemOpen(acme, makeEmail('omar'), NOW)],
];

test.each(JOINS)(
  'AC3: joining %s lets one person in: who is invited and who left stay as they were',
  async (_, join) => {
    await withBoth(async (at) => {
      await left(at, 'lee');
      const before = await others(at);
      const isIn = await join(at);
      const kept = await new DbMembers(at.db, assert.fail).kept(at.acme);
      const states = kept.map(({ email, state }: WorkspaceMember) => [email, state]).toSorted();
      assert.deepEqual(await others(at), before);
      assert.deepEqual(
        [isIn, states],
        [
          true,
          [
            [makeEmail('lee'), 'left'],
            [makeEmail('lina'), 'invited'],
            [makeEmail('omar'), 'active'],
          ],
        ],
      );
    });
  },
);

test.each(JOINS)(
  'AC5: joining %s waits for the person being marked as left, and then lets nobody in',
  async (_, join) => {
    await withBoth(async (at) => {
      const { joining } = await at.db.transaction().execute(async (trx) => {
        await trx
          .updateTable('workspace_members')
          .set({ state: 'left' })
          .where('email', '=', makeEmail('omar'))
          .execute();
        const waiting = join(at);
        await untilWaiting(trx);
        return { joining: waiting };
      });
      const isIn = await joining;
      const kept = await at.store.withDigest(digestOf('one'));
      assert.deepEqual([isIn, kept?.state, kept?.isUsed], [false, 'left', false]);
    });
  },
);

test('AC3: an invitation is told with its own person’s state and role, whoever else is in the workspace', async () => {
  await withBoth(async (at) => {
    await left(at, 'omar');
    const { store, acme } = at;
    const told = [await store.withDigest(digestOf('one')), await store.lastTo(acme, makeEmail('omar'))];
    const waiting = await Promise.all(['omar', 'lina'].map((name) => store.openTo(makeEmail(name), NOW)));
    assert.deepEqual(
      [told.map((one) => [one?.state, one?.role]), waiting.map((open) => open.map(({ email }) => email))],
      [
        [
          ['left', 'client'],
          ['left', 'client'],
        ],
        [[], [makeEmail('lina')]],
      ],
    );
  });
});

test('AC5: a person invited again has the older invitation withdrawn, and nobody else’s', async () => {
  await withBoth(async ({ store, acme }) => {
    await store.send(acme, makeSentInvitation('three'));
    const kept = await Promise.all(['one', 'two', 'three'].map((token) => store.withDigest(digestOf(token))));
    assert.deepEqual(
      [kept.map((one) => one?.isWithdrawn), await store.redeem(digestOf('two'), NOW)],
      [[true, false, false], true],
    );
  });
});
