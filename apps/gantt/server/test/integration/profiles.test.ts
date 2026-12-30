// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What people chose to be known by on a real PostgreSQL (#393, #434): one row a person, the name and the photo changed
 * apart, each workspace reading only its own, and what the table itself refuses.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import { DbProfiles } from '../../src/infrastructure/database/profiles.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makePicture, makeProfile } from '../profiles.ts';
import { makeKey } from '../workspaces.ts';
import { COPY_WORKSPACE, queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

test('AC4: a name and a photo are kept apart, and the photo comes back as it was put in, with its version', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProfiles(db, COPY_WORKSPACE);
    await store.keep(makeEmail(), { picture: makePicture('a', 'image/webp') });
    await store.keep(makeEmail(), { name: 'Dana Rivers' });
    const [kept, picture] = [await store.all(), await store.picture(makeEmail())];
    const version = picture?.version ?? '';
    assert.match(version, /^[0-9a-f]{16}$/u);
    assert.deepEqual(
      [kept, picture],
      [[makeProfile({ name: 'Dana Rivers', picture: { version } })], { ...makePicture('a', 'image/webp'), version }],
    );
  });
});

test('AC6: another photo has another version, the same one the same, and one taken away or left to the account is gone', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProfiles(db, COPY_WORKSPACE);
    const versions: (string | undefined)[] = [];
    for (const letter of ['a', 'b', 'a']) {
      await store.keep(makeEmail(), { picture: makePicture(letter) });
      versions.push((await store.picture(makeEmail()))?.version);
    }
    assert.deepEqual([versions[0] === versions[2], versions[0] === versions[1]], [true, false]);
    for (const picture of ['none', 'account'] as const) {
      await store.keep(makeEmail(), { picture });
      assert.deepEqual([await store.all(), await store.picture(makeEmail())], [[makeProfile({ picture })], null]);
    }
  });
});

test('the account’s photo is kept beside what the person chose, and changes nothing of it', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProfiles(db, COPY_WORKSPACE);
    const account = 'https://photos.example/dana.png';
    await store.keep(makeEmail(), { account });
    await store.keep(makeEmail(), { name: 'Dana Rivers' });
    await store.keep(makeEmail(), { picture: 'none' });
    assert.deepEqual(await store.all(), [makeProfile({ name: 'Dana Rivers', picture: 'none', account })]);
    await assert.rejects(store.keep(makeEmail(), { account: 'http://photos.example/dana.png' }));
  });
});

test('what people chose is read in the same number of queries for one person and for twenty', async () => {
  await withWorkspace(async (db) => {
    const store = new DbProfiles(db, COPY_WORKSPACE);
    const run = async (count: number): Promise<number> => {
      const people = Array.from({ length: count }, (_, place) => makeEmail(`person${String(place)}`));
      for (const email of people) await store.keep(email, { name: 'Dana Rivers' });
      return queriesOf(db, (counting) => new DbProfiles(counting, COPY_WORKSPACE).all());
    };
    assert.equal(await run(1), await run(20));
  });
});

test('each workspace reads its own choice of the same person, and a delete of the workspace takes it', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbProfiles(db, scopeFor(acme)), new DbProfiles(db, scopeFor(lumen))];
    await ours.keep(makeEmail(), { name: 'Dana at Acme' });
    await theirs.keep(makeEmail(), { name: 'Dana at Lumen' });
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(lumen);
    const { rows } = await sql<{ name: string }>`select name from profiles`.execute(db);
    assert.deepEqual([await ours.all(), rows], [[makeProfile({ name: 'Dana at Acme' })], [{ name: 'Dana at Acme' }]]);
  });
});

test('a photo is read in its own workspace alone: none where the same person put none, each its own where both did', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbProfiles(db, scopeFor(acme)), new DbProfiles(db, scopeFor(lumen))];
    await ours.keep(makeEmail(), { name: 'Dana at Acme' });
    await theirs.keep(makeEmail(), { picture: makePicture('b') });
    const before = await ours.picture(makeEmail());
    await ours.keep(makeEmail(), { picture: makePicture('a') });
    const [own, other] = [await ours.picture(makeEmail()), await theirs.picture(makeEmail())];
    assert.deepEqual(
      [before, own?.bytes, other?.bytes, own?.version === other?.version],
      [null, makePicture('a').bytes, makePicture('b').bytes, false],
    );
  });
});

test('a copy that holds no workspace keeps nothing and says so', async () => {
  await withMigrated(async (db) => {
    const store = new DbProfiles(db, scopeFor(null));
    await assert.rejects(store.keep(makeEmail(), { name: 'Dana' }), { name: 'RefusedError' });
    assert.deepEqual([await store.all(), await store.picture(makeEmail())], [[], null]);
  });
});

test('the table refuses a photo that is only half there, over 1 MB, or kept beside another choice', async () => {
  await withWorkspace(async (db, _url, id) => {
    const dana = sql`${id}::uuid, ${makeEmail()}`;
    const rows = [
      sql`${dana}, 'own', null, null, null`,
      sql`${dana}, 'none', '\\x89'::bytea, 'image/png', 'v1'`,
      sql`${dana}, 'own', convert_to(repeat('x', 1048577), 'UTF8'), 'image/png', 'v1'`,
      sql`${dana}, 'own', '\\x89'::bytea, 'image/gif', 'v1'`,
      sql`${id}::uuid, ${makeEmail('Dana')}, 'none', null, null, null`,
    ];
    for (const row of rows) {
      const insert = sql`insert into profiles
        (workspace_id, email, picture_choice, picture, picture_type, picture_version) values (${row})`;
      await assert.rejects(insert.execute(db), /violates check constraint/u);
    }
  });
});
