// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the workspaces' store asks the database for a change of one: its row held from another change before it is read,
 * from the saves in it too where rows go, the change made of that, written with its line and told; and a small question alone for which keeping of it is kept now.
 *
 * @remarks
 * The database is a script here; two changes at once on the real one are in `test/integration/workspaceEdited.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import type { WorkspaceChanging, WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import { settingsText } from '../../src/infrastructure/database/keptWorkspace.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { makeKey, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** The workspace the store is asked for. */
const ACME = randomUUID();

/** The keepings of its row: as read, and as written by the change. */
const [READ, WRITTEN] = ['2026-12-30 09:00:00.000001+00', '2026-12-30 09:00:00.000002+00'];

/** Its row, its token sealed. */
function makeRow(): Record<string, unknown> {
  const secrets = new Sealer(makeKey()).seal(JSON.stringify(makeWorkspaceSecrets()));
  const settings: unknown = JSON.parse(settingsText(makeWorkspaceSettings()));
  return { id: ACME, name: 'Acme', address: 'acme', settings, secrets, keeping: READ };
}

/**
 * The store over a database that keeps this row (null: none), every other address free and no status, type or priority,
 * and the statements it was asked.
 */
function makeStore(row: Record<string, unknown> | null = makeRow()) {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.startsWith('update')) return [{ keeping: WRITTEN }];
    if (text.includes('where "address"')) return [];
    if (text.includes('AS types')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    return row !== null && text.startsWith('select') && text.includes('"workspaces"') ? [row] : [];
  });
  const store = new DbWorkspaces(db, new Sealer(makeKey()));
  return { store, asked, texts: () => asked.map(({ text }) => text) };
}

/** Where the first statement that holds each of these words stands among those asked. */
const placesOf = (texts: readonly string[], ...words: readonly string[]): number[] =>
  words.map((word) => texts.findIndex((text) => text.includes(word)));

/** A change that must never be asked for. */
const UNASKED: WorkspaceChanging = () => {
  throw new Error('made of no workspace');
};

/** Why the change was made. */
const ENTRY: WorkspaceEntry = { by: makeEmail('nadia'), comment: '', summary: 'Renamed' };

test('a change is made of the row as locked, written with its line and told: what is kept and the keeping it was made of', async () => {
  const { store, texts } = makeStore();
  const after = await store.change(ACME, (kept) => ({
    workspace: { ...kept, name: `${kept.name} Works` },
    entry: ENTRY,
  }));
  assert.deepEqual(
    [after.workspace.name, after.workspace.secrets, after.keeping, after.over],
    ['Acme Works', makeWorkspaceSecrets(), WRITTEN, READ],
  );
  const [first = '', ...rest] = texts();
  assert.match(first, /^select .* from "workspaces" where "id" = \$1 for no key update$/u);
  assert.deepEqual(
    [rest.at(-1)?.includes('pg_notify'), rest.some((text) => /insert into "?workspace_log/iu.test(text))],
    [true, true],
  );
  assert.match(rest.find((text) => text.startsWith('update "workspaces"')) ?? '', /"updated_at" = now\(\)/u);
});

test('the rows of the example that a change names go once no save holds the workspace, before the line is kept', async () => {
  const { store, texts } = makeStore();
  const gone = { recorded: { by: makeEmail('nadia'), reason: 'Demo' }, payments: ['PL-1'], members: [] };
  await store.change(ACME, (kept) => ({ workspace: kept, entry: { ...ENTRY, gone } }));
  const places = placesOf(texts(), 'FOR UPDATE', 'DELETE FROM payments', 'workspace_log');
  assert.deepEqual([places.includes(-1), places], [false, places.toSorted((a, b) => a - b)]);
});

test('a change that deletes nothing leaves the workspace to the saves in it', async () => {
  const { store, texts } = makeStore();
  await store.change(ACME, (kept) => ({ workspace: { ...kept, name: 'Lumen Works' }, entry: ENTRY }));
  assert.deepEqual(
    texts().filter((text) => /for update/iu.test(text)),
    [],
  );
});

test('a change that moves the address waits for the saves in the workspace before it takes the turn of every address', async () => {
  const { store, texts } = makeStore();
  await store.change(ACME, (kept) => ({ workspace: { ...kept, address: 'lumen' }, entry: ENTRY }));
  const places = placesOf(texts(), 'FOR UPDATE', "hashtext('workspaces')", '"address" =');
  assert.deepEqual([places.includes(-1), places], [false, places.toSorted((a, b) => a - b)]);
});

test('a change that makes nothing writes and tells nothing, and answers the row as it was read', async () => {
  const { store, asked } = makeStore();
  const after = await store.change(ACME, () => null);
  assert.deepEqual([after.workspace.name, after.keeping, after.over, asked.length], ['Acme', READ, READ, 1]);
});

test('a change with no line of its own leaves the history as it is', async () => {
  const { store, texts } = makeStore();
  await store.change(ACME, (kept) => ({ workspace: kept, entry: null }));
  assert.deepEqual(
    texts().filter((text) => text.includes('workspace_log')),
    [],
  );
});

test('a change of a workspace kept no more is refused in words, before anything is made of it', async () => {
  const { store, asked } = makeStore(null);
  await assert.rejects(store.change(ACME, UNASKED), {
    name: 'RefusedError',
    message: 'This copy holds no workspace yet: sign in to make one, then do this again',
  });
  await assert.rejects(store.change('workspace-1', UNASKED), { name: 'RefusedError' });
  assert.equal(asked.length, 1);
});

test('what a change refuses is thrown as it is, with nothing written', async () => {
  const { store, asked } = makeStore();
  const refusing = (): never => {
    throw new RangeError('not this one');
  };
  await assert.rejects(store.change(ACME, refusing), { name: 'RangeError', message: 'not this one' });
  assert.equal(asked.length, 1);
});

test('which keeping a workspace is at is asked with neither its settings nor its tokens', async () => {
  const { store, asked, texts } = makeStore();
  assert.deepEqual([await store.keepingOf(ACME), await store.keepingOf('workspace-1'), asked.length], [READ, null, 1]);
  assert.doesNotMatch(texts().join(), /settings|secrets/u);
});

test('what a workspace is called and whose it is are asked with neither its other settings nor its tokens', async () => {
  const owner = makeEmail('nadia');
  const { store, texts } = makeStore({
    id: ACME,
    name: 'Acme',
    owner,
    ownerAccount: null,
    ownerName: makeEmail('priya'),
  });
  const settings = { owner, ownerAccount: undefined, ownerName: makeEmail('priya') };
  assert.deepEqual(
    [await store.owned(ACME), await store.owned('workspace-1')],
    [{ id: ACME, name: 'Acme', settings }, null],
  );
  assert.deepEqual(
    [
      ...texts()
        .join()
        .matchAll(/settings(?:->>'\w+')?|secrets/gu),
    ].map(String),
    ["settings->>'owner'", "settings->>'ownerAccount'", "settings->>'ownerName'"],
  );
});

test('a workspace kept no more is at no keeping, and is read as none', async () => {
  const { store } = makeStore(null);
  const read = [await store.keepingOf(ACME), await store.asKept(ACME), await store.byId(ACME), await store.owned(ACME)];
  assert.deepEqual(read, [null, null, null, null]);
});

test('a workspace is read with the keeping it is at, its row not held from who saves it', async () => {
  const { store, texts } = makeStore();
  const kept = await store.asKept(ACME);
  assert.deepEqual([kept?.workspace.name, kept?.keeping, await store.byId(ACME)], ['Acme', READ, kept?.workspace]);
  assert.doesNotMatch(texts().join(), /for update/u);
});
