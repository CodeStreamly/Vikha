// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the store of the invitations and the tracker's settings ask the database for: a workspace's icon, which may be a
 * few hundred kilobytes, only where a person is shown it, and one row where one is wanted.
 *
 * @remarks
 * The database is a script here; the real one is in `test/integration/iconsAsked.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import { NO_WORKSPACE, RefusedError } from '../../src/domain/recording.ts';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { trackerHeld } from '../../src/infrastructure/database/trackerRead.ts';
import { makeEmail } from '../factories.ts';
import { makeKeptInvitation } from '../inviting.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeIcon, makeWorkspaceSettings } from '../workspaces.ts';

/** The workspace asked about, and the second it is. */
const [ACME, NOW] = [randomUUID(), 1000];

/** Omar's open invitation as the database answers it, with Acme's icon where it was asked for. */
function rowOf(text: string): Record<string, unknown> {
  const { role, ...kept } = makeKeptInvitation({ workspace: { id: ACME, name: 'Acme' } });
  return { ...kept, role, roleName: null, ...(text.includes("'logo'") ? { logo: makeIcon() } : {}) };
}

/** The store over a database that holds that invitation, and what it was asked. */
function makeStore(rows = (text: string) => [rowOf(text)]) {
  const { db, asked } = scriptedDatabase(rows);
  return { store: new DbInvitations(db), asked };
}

test('the invitations a person is shown come all, each with its workspace’s icon', async () => {
  const { store, asked } = makeStore();
  const shown = await store.openTo(makeEmail('omar'), NOW);
  assert.deepEqual(shown, [
    { workspace: { id: ACME, name: 'Acme' }, logo: makeIcon(), by: 'Dana', email: makeEmail('omar') },
  ]);
  assert.deepEqual(
    asked.map(({ text }) => text.includes(' limit ')),
    [false],
  );
});

test('one invitation, by its link or the last to an address, is asked for alone and without the icon', async () => {
  const { store, asked } = makeStore();
  const kept = [await store.withDigest('digest-1'), await store.lastTo(ACME, makeEmail('omar'))];
  const one = makeKeptInvitation({ workspace: { id: ACME, name: 'Acme' } });
  assert.deepEqual(kept, [one, one]);
  assert.deepEqual(
    asked.map(({ text, values }) => [text.includes('logo'), / limit \$\d+$/u.test(text), values.at(-1)]),
    [
      [false, true, 1],
      [false, true, 1],
    ],
  );
});

test('whether an invitation waits is asked as yes or no: of one row, its id alone', async () => {
  const [there, none] = [makeStore(() => [{ id: randomUUID() }]), makeStore(() => [])];
  const answers = [await there.store.hasOpen(makeEmail('omar'), NOW), await none.store.hasOpen(makeEmail('omar'), NOW)];
  assert.deepEqual(answers, [true, false]);
  assert.deepEqual(
    there.asked.map(({ text, values }) => [text.slice(0, text.indexOf(' FROM ')), text.endsWith(' LIMIT 1'), values]),
    [['SELECT i.id', true, [makeEmail('omar'), NOW]]],
  );
});

test('the tracker’s settings are held by reading them alone, and a workspace that is gone is refused', async () => {
  const { tracker } = makeWorkspaceSettings();
  const { db, asked } = scriptedDatabase(() => [{ tracker }]);
  assert.deepEqual(await trackerHeld({ db, scope: scopeFor(ACME) }), tracker);
  assert.deepEqual(asked, [
    {
      text: "SELECT settings -> 'tracker' AS tracker FROM workspaces WHERE id = $1::uuid FOR NO KEY UPDATE",
      values: [ACME],
    },
  ]);
  const gone = scriptedDatabase(() => []);
  await assert.rejects(trackerHeld({ db: gone.db, scope: scopeFor(ACME) }), new RefusedError(NO_WORKSPACE));
});
