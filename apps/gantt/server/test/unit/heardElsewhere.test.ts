// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a server does with a workspace another server changed or deleted, or that it opened itself as kept: what it
 * lets go, what it keeps, whom it goes on hearing, and what it says when it could not follow.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CopyWorkspaces } from '../../src/application/copyWorkspaces.ts';
import { CopyWorkspace } from '../../src/application/workspace.ts';
import type { WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeOpening, MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { KeptReports } from '../serving.ts';

/** A line of the history. */
const LINE: WorkspaceEntry = { by: makeEmail('nadia'), comment: '', summary: 'Changed' };

/** Two servers over Acme's store. */
async function twoServers(): Promise<{
  readonly store: MemoryWorkspaces;
  readonly one: MemoryCopy;
  readonly other: MemoryCopy;
}> {
  const store = new MemoryWorkspaces(makeKeptWorkspace());
  return { store, one: await openCopy(store), other: await openCopy(store) };
}

/** Acme is called this from now on. */
function renamed({ copy }: MemoryCopy, name: string): Promise<unknown> {
  return copy.edit((held) => ({ ...held, name }), LINE);
}

/** Acme deleted by its owner. */
function deleted({ copy }: MemoryCopy): Promise<boolean> {
  return copy.remove({ by: 'copy key', name: 'Acme' });
}

/** The copy's workspaces as this server serves them, Acme the first and none beside it. */
function servedBy({ copy, belonging }: MemoryCopy, store: MemoryWorkspaces): CopyWorkspaces {
  const open = async (): Promise<CopyWorkspace> => (await openCopy(new MemoryWorkspaces())).copy;
  return new CopyWorkspaces(copy, makeOpening({ store, belonging, open }));
}

test('the tasks kept here of a workspace changed on another server stay, those of one deleted there go', async () => {
  const { one, other } = await twoServers();
  await renamed(one, 'Lumen Works');
  await other.copy.settled();
  const changed = other.folders.drops;
  await renamed(one, 'Acme');
  await deleted(one);
  await other.copy.settled();
  assert.deepEqual([changed, other.folders.drops, other.copy.isEmpty()], [0, 1, true]);
});

test('a change of another server that could not be taken up is told with what was being done', async () => {
  const { store, one, other } = await twoServers();
  const [reporter, away] = [new KeptReports(), new Error('The database is gone')];
  const server = await CopyWorkspace.open({ ...other.deps, reporter }, other.copy.held());
  store.keepingOf = () => Promise.reject(away);
  await renamed(one, 'Lumen Works');
  await server.settled();
  assert.deepEqual(reporter.reports, [[away, { action: "take up another server's change of the workspace" }]]);
});

test('a workspace is heard of once, however often it is saved, and by nobody once it is deleted', async () => {
  const { store, one } = await twoServers();
  const hear = store.feed.hear.bind(store.feed);
  const begun: string[] = [];
  store.feed.hear = (id, heard) => {
    begun.push(id);
    return hear(id, heard);
  };
  await renamed(one, 'Lumen Works');
  await renamed(one, 'Acme');
  const followed = store.feed.followers;
  await deleted(one);
  assert.deepEqual([begun, followed, store.feed.followers], [[], 2, 0]);
});

test('a demo kept from before is caught up at the first reading of its plan, on a server that has just started', async () => {
  const before = await openCopy();
  await before.copy.welcome(makeNewcomer());
  before.calendar.demo = '2026-12-05';
  const started = await CopyWorkspace.open(before.deps, before.copy.held());
  const kept = started.held()?.settings;
  await started.parts().plans.last();
  assert.notDeepEqual(started.held()?.settings, kept);
});

test('the first workspace is named to nobody once another server deleted it, five seconds later at most', async () => {
  const { store, one, other } = await twoServers();
  const workspaces = servedBy(other, store);
  store.isTelling = false;
  const isNamed = (await workspaces.of('workspace-1')) === other.copy;
  await deleted(one);
  other.moment.at += 5;
  assert.deepEqual([isNamed, await workspaces.of('workspace-1')], [true, null]);
});

test('a workspace that is not the first is looked for though the word of the first cannot be had', async () => {
  const { store, other } = await twoServers();
  const workspaces = servedBy(other, store);
  store.keepingOf = () => Promise.reject(new Error('The database is gone'));
  other.moment.at += 5;
  assert.equal(await workspaces.of('quillbrook-1'), null);
});
