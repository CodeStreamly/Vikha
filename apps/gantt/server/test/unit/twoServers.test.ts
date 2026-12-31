// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two servers over one database, each holding the same workspace: what one keeps is never written back by the other
 * from what it remembers, whether or not the other has heard of it yet, and is held by both once it is told.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CopyWorkspace } from '../../src/application/workspace.ts';
import type { EditIfNeeded } from '../../src/domain/teamPlace.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import type { WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { makeTeammate, makeWorkspaceDraft, makeWorkspaceSecrets } from '../workspaces.ts';

/** Two servers over one store, and the store. */
interface Servers {
  readonly store: MemoryWorkspaces;
  readonly one: MemoryCopy;
  readonly other: MemoryCopy;
}

/** Two servers over the store of this workspace (null: of none). */
async function serversOver(workspace: Workspace | null = makeKeptWorkspace()): Promise<Servers> {
  const store = new MemoryWorkspaces(workspace);
  return { store, one: await openCopy(store), other: await openCopy(store) };
}

/** Two servers over one demo, made on 2026-12-03, one that has not heard of the other's writes since. */
async function serversOverDemo(): Promise<Servers> {
  const store = new MemoryWorkspaces();
  const one = await openCopy(store);
  await one.copy.welcome(makeNewcomer());
  const other = await openCopy(store);
  store.isTelling = false;
  return { store, one, other };
}

/** A line of the history that says this. */
function lineOf(summary: string): WorkspaceEntry {
  return { by: makeEmail('nadia'), comment: '', summary };
}

/** The workspace called this from now on. */
function named(name: string): EditIfNeeded {
  return (held) => ({ ...held, name });
}

/** The workspace's tracker moved to Lumen Works', its token with it. */
const TRACKER_SET: EditIfNeeded = (held) => ({
  ...held,
  settings: { ...held.settings, tracker: { ...held.settings.tracker, site: 'https://lumen.example' } },
  secrets: makeWorkspaceSecrets({ trackerToken: 'token-2' }),
});

/** How many times this server made the parts of its workspace again, from now on. */
function partsMade({ copy }: MemoryCopy): { times: number } {
  const made = { times: 0 };
  copy.watch(() => {
    made.times += 1;
    return Promise.resolve();
  });
  return made;
}

/** This server opened anew over its store, Omar named the owner by another while it makes the parts of a workspace so. */
async function openedNamingOwner(
  { deps, copy }: MemoryCopy,
  isSo: (made: Workspace) => boolean,
): Promise<CopyWorkspace> {
  const partsOf: typeof deps.partsOf = async (workspace) => {
    const isThen = workspace !== null && workspace.settings.owner === undefined && isSo(workspace);
    if (isThen) await deps.store.keepOwner(workspace.id, makeEmail('omar'));
    return deps.partsOf(workspace);
  };
  return CopyWorkspace.open({ ...deps, partsOf }, copy.held());
}

/** The error's kind and message a promise rejects with; 'resolved' when it does not. */
function refusalOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(() => 'resolved', String);
}

test("a workspace renamed on a server that has not heard of the tracker another connected keeps the tracker's address and token", async () => {
  const { store, one, other } = await serversOver();
  store.isTelling = false;
  await one.copy.edit(TRACKER_SET, lineOf('Tracker'));
  const kept = await other.copy.edit(named('Lumen Works'), lineOf('Renamed'));
  const seen = [store.kept, kept, other.copy.held()].map((workspace) => [
    workspace?.name,
    workspace?.settings.tracker.site,
    workspace?.secrets.trackerToken,
  ]);
  assert.deepEqual(seen, [
    ['Lumen Works', 'https://lumen.example', 'token-2'],
    ['Lumen Works', 'https://lumen.example', 'token-2'],
    ['Lumen Works', 'https://lumen.example', 'token-2'],
  ]);
});

test('two saves of one workspace at once on two servers are both kept, each with its line in the history', async () => {
  const { store, one, other } = await serversOver();
  await Promise.all([
    one.copy.edit(TRACKER_SET, lineOf('Tracker')),
    other.copy.edit(named('Lumen Works'), lineOf('Renamed')),
  ]);
  assert.deepEqual(
    [store.kept?.name, store.kept?.settings.tracker.site, store.log.map(({ summary }) => summary)],
    ['Lumen Works', 'https://lumen.example', ['Tracker', 'Renamed']],
  );
});

test('what one server kept is held by the other once it is told, its parts made again once; the one that saved made its once', async () => {
  const { one, other } = await serversOver();
  const made = [partsMade(one), partsMade(other)];
  await one.copy.edit(named('Lumen Works'), lineOf('Renamed'));
  await Promise.all([one.copy.settled(), other.copy.settled()]);
  assert.deepEqual([other.copy.held()?.name, made], ['Lumen Works', [{ times: 1 }, { times: 1 }]]);
});

test('a change told that left the workspace itself as it was makes no part again, on neither server', async () => {
  const { store, one, other } = await serversOver();
  const made = [partsMade(one), partsMade(other)];
  store.feed.tell('workspace-1');
  await Promise.all([one.copy.settled(), other.copy.settled()]);
  assert.deepEqual(made, [{ times: 0 }, { times: 0 }]);
});

test('an edit that finds its work done by another server writes nothing, and the server holds what the other kept', async () => {
  const { store, one, other } = await serversOver();
  store.isTelling = false;
  const once: EditIfNeeded = (held) => (held.name === 'Lumen Works' ? null : { ...held, name: 'Lumen Works' });
  await one.copy.edit(once, lineOf('Renamed'));
  const kept = await other.copy.edit(once, lineOf('Renamed too'));
  assert.deepEqual(
    [kept.name, other.copy.held()?.name, store.log.map(({ summary }) => summary)],
    ['Lumen Works', 'Lumen Works', ['Renamed']],
  );
});

test('an edit that refuses keeps nothing and the workspace held stays, its parts too', async () => {
  const { store, one } = await serversOver();
  const parts = one.copy.parts();
  const refusing: EditIfNeeded = () => {
    throw new RangeError('not this one');
  };
  const refusal = await refusalOf(one.copy.edit(refusing, lineOf('Refused')));
  assert.deepEqual(
    [refusal, store.kept?.name, store.log, one.copy.parts() === parts],
    ['RangeError: not this one', 'Acme', [], true],
  );
});

test('a save of a workspace another server deleted is refused in words, before the delete is heard of and after', async () => {
  const { store, one, other } = await serversOver();
  store.isTelling = false;
  await one.copy.remove({ by: 'copy key', name: 'Acme' });
  const before = await refusalOf(other.copy.edit(named('Lumen Works'), lineOf('Renamed')));
  store.feed.tell('workspace-1');
  const after = await refusalOf(other.copy.edit(named('Lumen Works'), lineOf('Renamed')));
  assert.deepEqual(
    [before, after, store.kept, store.log],
    [
      'RefusedError: This copy holds no workspace yet: sign in to make one, then do this again',
      'RefusedError: This copy holds no workspace',
      null,
      [],
    ],
  );
});

test('a workspace deleted on one server is held no more on the other, its task copy there gone, and heard of no more', async () => {
  const { store, one, other } = await serversOver();
  await one.copy.remove({ by: 'copy key', name: 'Acme' });
  await other.copy.settled();
  assert.deepEqual(
    [other.copy.held(), other.folders.drops, one.folders.drops, store.feed.followers, other.failed],
    [null, 1, 1, 0, []],
  );
});

test('a workspace another server renamed is deleted by the name it has now, never by the one this server remembers', async () => {
  const { store, one, other } = await serversOver();
  store.isTelling = false;
  await one.copy.edit(named('Lumen Works'), lineOf('Renamed'));
  const refusal = await refusalOf(other.copy.remove({ by: 'copy key', name: 'Acme' }));
  await other.copy.remove({ by: 'copy key', name: 'Lumen Works' });
  assert.deepEqual([refusal, store.kept], ["RefusedError: Type the workspace's name, Lumen Works, to delete it", null]);
});

test("the member who came in first is the owner on both servers, and the other server's edits keep them so", async () => {
  const { store, one, other } = await serversOver();
  await one.copy.enter(makeEmail('dana'));
  await other.copy.settled();
  await other.copy.edit(named('Lumen Works'), lineOf('Renamed'));
  assert.deepEqual([other.copy.roleOf(makeEmail('dana')), store.kept?.settings.owner], ['owner', 'dana@acme.example']);
});

test('a person put on the team of a demo by one server stays on it, and is admitted, once another catches the demo up', async () => {
  const { store, one, other } = await serversOverDemo();
  const joined: EditIfNeeded = (held) => {
    const { team = {} } = held.settings;
    return {
      ...held,
      settings: { ...held.settings, team: { ...team, person: [...(team.person ?? []), makeTeammate()] } },
    };
  };
  await one.copy.edit(joined, lineOf('Omar joined'));
  other.calendar.demo = '2026-12-05';
  await other.copy.caughtUp();
  const people = (store.kept?.settings.team?.person ?? []).map(({ account }) => account);
  const admitted = (await other.copy.team()).members.map(({ id }) => id);
  assert.deepEqual(
    [people, admitted, store.kept?.settings.caughtUpTo],
    [['dev-1', 'pm-1', 'dev-9'], ['dev-1', 'pm-1', 'dev-9'], '2026-12-05'],
  );
});

test('a demo caught up on one server is caught up on the other once told, with no line in its history', async () => {
  const { store, one, other } = await serversOverDemo();
  store.isTelling = true;
  const [lines, made] = [store.log.length, [partsMade(one), partsMade(other)]];
  one.calendar.demo = '2026-12-05';
  await one.copy.caughtUp();
  await Promise.all([one.copy.settled(), other.copy.settled()]);
  assert.deepEqual(
    [other.copy.held()?.settings.caughtUpTo, store.log.length - lines, made],
    ['2026-12-05', 0, [{ times: 0 }, { times: 1 }]],
  );
});

test('an example deleted on a server that has not heard how far another caught it up takes the records of those days too', async () => {
  const { one, other } = await serversOverDemo();
  one.calendar.demo = '2027-01-04';
  await one.copy.caughtUp();
  await other.copy.clearExample(makeEmail('pat'));
  assert.deepEqual(other.studio.spans.at(-1), { after: null, upTo: '2027-01-04' });
});

test('a workspace another server changed that cannot be held is reported, the one held stays, and the next word takes it up', async () => {
  const { store, one, other } = await serversOver();
  const asKept = store.asKept.bind(store);
  store.asKept = () => Promise.reject(new Error('The database is gone'));
  store.feed.tell('workspace-1');
  store.isTelling = false;
  await store.keepOwner('workspace-1', makeEmail('omar'));
  store.feed.tell('workspace-1');
  await Promise.all([one.copy.settled(), other.copy.settled()]);
  const stayed = other.copy.held()?.settings.owner;
  store.asKept = asKept;
  store.feed.tell('workspace-1');
  await other.copy.settled();
  assert.deepEqual(
    [other.failed, stayed, other.copy.held()?.settings.owner],
    [['Error: The database is gone'], undefined, 'omar@acme.example'],
  );
});

test('a change another server keeps while this one makes the parts of its own save is taken up right after', async () => {
  const { one } = await serversOver();
  const saving = await openedNamingOwner(one, ({ name }) => name === 'Lumen Works');
  await saving.edit(named('Lumen Works'), lineOf('Renamed'));
  await saving.settled();
  assert.equal(saving.held()?.settings.owner, 'omar@acme.example');
});

test('a workspace kept anew between the read of it and the hearing of its changes is held as kept', async () => {
  const { one } = await serversOver();
  const late = await openedNamingOwner(one, () => true);
  assert.equal(late.held()?.settings.owner, 'omar@acme.example');
});

test("a change another server keeps of a workspace just made here is taken up once the workspace's parts are made", async () => {
  const { one } = await serversOver(null);
  const making = await openedNamingOwner(one, () => true);
  await making.start(makeWorkspaceDraft(), null);
  await making.settled();
  assert.equal(making.held()?.settings.owner, 'omar@acme.example');
});

test('an edit that changes nothing writes nothing and makes no part again', async () => {
  const { store, one } = await serversOver();
  const made = partsMade(one);
  await one.copy.edit(() => null, lineOf('Renamed'));
  assert.deepEqual([made.times, store.log], [0, []]);
});
