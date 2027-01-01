// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the workspaces' store asks the database for a change of one: its row locked before it is read, the change made
 * of that, written with its line and told; and a small question alone for which keeping of it is kept now.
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

/** The store over a database that keeps this row (null: none) and no status, type or priority, and the statements it was asked. */
function makeStore(row: Record<string, unknown> | null = makeRow()) {
  const { db, asked } = scriptedDatabase((text) => {
    if (text.startsWith('update')) return [{ keeping: WRITTEN }];
    if (text.includes('AS types')) return [{ statuses: [], types: [], priorities: [], choices: [] }];
    return row !== null && text.startsWith('select') && text.includes('"workspaces"') ? [row] : [];
  });
  const store = new DbWorkspaces(db, new Sealer(makeKey()));
  return { store, asked, texts: () => asked.map(({ text }) => text) };
}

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
  assert.match(first, /^select .* from "workspaces" where "id" = \$1 for update$/u);
  assert.deepEqual(
    [rest.at(-1)?.includes('pg_notify'), rest.some((text) => /insert into "?workspace_log/iu.test(text))],
    [true, true],
  );
  assert.match(rest.find((text) => text.startsWith('update "workspaces"')) ?? '', /"updated_at" = now\(\)/u);
});

test('the rows of the example that the line of a change names go before the line is kept', async () => {
  const { store, texts } = makeStore();
  const gone = { recorded: { by: makeEmail('nadia'), reason: 'Demo' }, payments: ['PL-1'], members: [] };
  await store.change(ACME, (kept) => ({ workspace: kept, entry: { ...ENTRY, gone } }));
  const [deleted, line] = ['DELETE FROM payments', 'workspace_log'].map((word) =>
    texts().findIndex((text) => text.includes(word)),
  );
  assert.deepEqual([deleted !== -1, (deleted ?? 0) < (line ?? 0)], [true, true]);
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

test('a workspace kept no more is at no keeping, and is read as none', async () => {
  const { store } = makeStore(null);
  assert.deepEqual([await store.keepingOf(ACME), await store.asKept(ACME), await store.byId(ACME)], [null, null, null]);
});

test('a workspace is read with the keeping it is at, its row not held from who saves it', async () => {
  const { store, texts } = makeStore();
  const kept = await store.asKept(ACME);
  assert.deepEqual([kept?.workspace.name, kept?.keeping, await store.byId(ACME)], ['Acme', READ, kept?.workspace]);
  assert.doesNotMatch(texts().join(), /for update/u);
});
