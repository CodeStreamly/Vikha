// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The notes members keep on people, on a real PostgreSQL (#12): each author reads and changes their own alone, in their
 * own workspace, and nobody who follows the workspace is told of one.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DbNotes } from '../../src/infrastructure/database/personNotes.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { makeKey } from '../workspaces.ts';
import { COPY_WORKSPACE, queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** A note written on 3 Dec 2026. */
const note = (text: string): { text: string; at: string } => ({ text, at: '2026-12-03T14:05' });

test('AC5: an author reads their own notes alone, one written again in place of the first, one emptied gone', async () => {
  await withWorkspace(async (db) => {
    const store = new DbNotes(db, COPY_WORKSPACE);
    await store.keep(makeEmail(), 'pm-1', note('One'));
    await store.keep(makeEmail(), 'dev-9', note('Lee'));
    await store.keep(makeEmail('pat'), 'pm-1', note('Their own'));
    await store.keep(makeEmail(), 'pm-1', { text: 'Two', at: '2026-12-04T09:00' });
    await store.keep(makeEmail(), 'dev-9', null);
    assert.deepEqual(await store.of(makeEmail()), { 'pm-1': { text: 'Two', at: '2026-12-04T09:00' } });
    assert.deepEqual(await store.of(makeEmail('pat')), { 'pm-1': note('Their own') });
  });
});

test('AC5: one address keeps notes apart in two workspaces, and the delete of one takes its own alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbNotes(db, scopeFor(acme)), new DbNotes(db, scopeFor(lumen))];
    await ours.keep(makeEmail(), 'pm-1', note('Acme'));
    const before = await theirs.of(makeEmail());
    await theirs.keep(makeEmail(), 'pm-1', note('Lumen'));
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    assert.deepEqual(
      [before, await ours.of(makeEmail()), await theirs.of(makeEmail())],
      [{}, {}, { 'pm-1': note('Lumen') }],
    );
  });
});

test('AC5: a note emptied goes alone: another author’s on the same person stays, and their own in another workspace', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbNotes(db, scopeFor(acme)), new DbNotes(db, scopeFor(lumen))];
    await ours.keep(makeEmail(), 'pm-1', note('Acme'));
    await ours.keep(makeEmail('pat'), 'pm-1', note('Their own'));
    await theirs.keep(makeEmail(), 'pm-1', note('Lumen'));
    await ours.keep(makeEmail(), 'pm-1', null);
    assert.deepEqual(
      [await ours.of(makeEmail()), await ours.of(makeEmail('pat')), await theirs.of(makeEmail())],
      [{}, { 'pm-1': note('Their own') }, { 'pm-1': note('Lumen') }],
    );
  });
});

test('one note and twenty are read in one query', async () => {
  await withWorkspace(async (db) => {
    const store = new DbNotes(db, COPY_WORKSPACE);
    const read = (): Promise<number> =>
      queriesOf(db, (counting) => new DbNotes(counting, COPY_WORKSPACE).of(makeEmail()));
    await store.keep(makeEmail(), 'dev-1', note('1'));
    const one = await read();
    for (let n = 2; n <= 20; n += 1) await store.keep(makeEmail(), `dev-${String(n)}`, note(String(n)));
    assert.deepEqual([one, await read()], [1, 1]);
  });
});
