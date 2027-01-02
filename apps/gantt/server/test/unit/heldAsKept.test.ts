// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A request is answered by the workspace as its store has it, on a server that heard nothing of a change: the word it
 * goes by is never older than five seconds, one question asks for all who come together, and a store that does not
 * answer is an error to whoever asks.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CopyWorkspace } from '../../src/application/workspace.ts';
import type { EditIfNeeded } from '../../src/domain/teamPlace.ts';
import type { WorkspaceEntry } from '../../src/application/workspacePorts.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';

/** A server paused since it last heard anything, another beside it, their store, and the questions asked since. */
interface Paused {
  readonly store: MemoryWorkspaces;
  readonly one: MemoryCopy;
  readonly other: MemoryCopy;
  /** How many times the store was asked which keeping it has, since both servers were opened. */
  readonly questions: () => number;
}

/** Two servers over Acme's store, neither told of what the other keeps. */
async function pausedServer(): Promise<Paused> {
  const store = new MemoryWorkspaces(makeKeptWorkspace());
  const [one, other] = [await openCopy(store), await openCopy(store)];
  store.isTelling = false;
  const before = store.questions;
  return { store, one, other, questions: () => store.questions - before };
}

/** What a store that does not answer rejects with. */
function unanswered(): Promise<never> {
  return Promise.reject(new Error('The database is gone'));
}

/** The store's question goes unanswered, until what is returned is called. */
function broken(store: MemoryWorkspaces, question: 'keepingOf' | 'asKept'): () => void {
  Object.defineProperty(store, question, { value: unanswered, configurable: true });
  return () => {
    Reflect.deleteProperty(store, question);
  };
}

/** A line of the history. */
const LINE: WorkspaceEntry = { by: makeEmail('nadia'), comment: '', summary: 'Changed' };

/** Nobody but Pat on the team. */
const DANA_OUT: EditIfNeeded = (held) => {
  const { team = {} } = held.settings;
  const person = (team.person ?? []).filter(({ account }) => account !== 'dev-1');
  return { ...held, settings: { ...held.settings, team: { ...team, person } } };
};

/** The ids of the people on the team of the workspace this server holds. */
function onTeam({ copy }: MemoryCopy): (string | undefined)[] {
  return (copy.held()?.settings.team?.person ?? []).map(({ account }) => account);
}

/** How many questions were asked by a request four seconds from now, and by it and one a second later. */
async function askedByFive({ other, questions }: Paused): Promise<[within: number, then: number]> {
  other.moment.at += 4;
  await other.copy.heldAsKept();
  const within = questions();
  other.moment.at += 1;
  await other.copy.heldAsKept();
  return [within, questions()];
}

/** The error's kind and message a promise rejects with; 'resolved' when it does not. */
function refusalOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(() => 'resolved', String);
}

test('a person taken out on another server is out here at the first request five seconds later, heard of or not', async () => {
  const { one, other } = await pausedServer();
  await one.copy.edit(DANA_OUT, LINE);
  const before = onTeam(other);
  other.moment.at += 5;
  await other.copy.heldAsKept();
  assert.deepEqual(
    [before, onTeam(other), (await other.copy.team()).members.map(({ id }) => id)],
    [['dev-1', 'pm-1'], ['pm-1'], ['pm-1']],
  );
});

test('requests within five seconds of a sure word ask nothing, and time alone asks nothing at all', async () => {
  const { other, questions } = await pausedServer();
  other.moment.at += 4;
  await other.copy.heldAsKept();
  other.moment.at += 600;
  await other.copy.settled();
  assert.equal(questions(), 0);
});

test('a workspace found as it is held is asked about once in five seconds, its parts left as they were', async () => {
  const paused = await pausedServer();
  const { copy, moment } = paused.other;
  const parts = copy.parts();
  moment.at += 5;
  await copy.heldAsKept();
  assert.deepEqual([await askedByFive(paused), copy.parts() === parts], [[1, 2], true]);
});

test('requests that come together, one while the question is on its way, share the one question', async () => {
  const { store, one, other, questions } = await pausedServer();
  await one.copy.edit(DANA_OUT, LINE);
  other.moment.at += 5;
  const [asked, answered] = [Promise.withResolvers<null>(), Promise.withResolvers<null>()];
  const keepingOf = store.keepingOf.bind(store);
  store.keepingOf = async (id) => {
    asked.resolve(null);
    await answered.promise;
    return keepingOf(id);
  };
  const together = [other.copy.heldAsKept(), other.copy.heldAsKept()];
  await asked.promise;
  const later = other.copy.heldAsKept();
  answered.resolve(null);
  await Promise.all([...together, later]);
  assert.deepEqual([questions(), onTeam(other)], [1, ['pm-1']]);
});

test.each([
  { answer: 'the very keeping held', keeping: '0', isHeard: false, asked: 0 },
  { answer: 'another keeping', keeping: '1', isHeard: false, asked: 1 },
  { answer: 'no such workspace', keeping: null, isHeard: false, asked: 1 },
  { answer: 'the keeping held before a change was heard of', keeping: '0', isHeard: true, asked: 1 },
])('a question asked with others’ and answered by $answer spares $asked of its own', async (row) => {
  const { store, other, questions } = await pausedServer();
  other.moment.at += 5;
  const answer = other.copy.asking();
  store.keepingOf = row.isHeard ? unanswered : store.keepingOf.bind(store);
  const heard = row.isHeard ? ['workspace-1'] : [];
  heard.forEach((id) => {
    store.feed.tell(id);
  });
  await other.copy.settled();
  Reflect.deleteProperty(store, 'keepingOf');
  answer(row.keeping);
  await other.copy.heldAsKept();
  assert.equal(questions(), row.asked);
});

test('a question asked with others’ makes a word sure from when it was asked, not from its answer', async () => {
  const { other, questions } = await pausedServer();
  other.moment.at += 5;
  const answer = other.copy.asking();
  other.moment.at += 4;
  answer('0');
  await other.copy.heldAsKept();
  const within = questions();
  other.moment.at += 1;
  await other.copy.heldAsKept();
  assert.deepEqual([within, questions()], [0, 1]);
});

test("a server's own save is a sure word for the five seconds after it, one that found its work done too", async () => {
  const paused = await pausedServer();
  const { copy, moment } = paused.other;
  moment.at += 4;
  await copy.edit(DANA_OUT, LINE);
  moment.at += 4;
  await copy.heldAsKept();
  await copy.edit(() => null, LINE);
  assert.deepEqual(await askedByFive(paused), [0, 1]);
});

test('a request waits for no change on its way while the word is sure, and in an empty copy never', async () => {
  const [{ other }, empty] = [await pausedServer(), await openCopy(new MemoryWorkspaces())];
  empty.moment.at += 600;
  const order: string[] = [];
  const making = [
    other.copy.edit(DANA_OUT, LINE).then(() => order.push('saved')),
    empty.copy.welcome(makeNewcomer()).then(() => order.push('made')),
  ];
  await Promise.all([other.copy.heldAsKept(), empty.copy.heldAsKept()]);
  order.push('served');
  await Promise.all(making);
  assert.deepEqual(order, ['served', 'saved', 'made']);
});

test('a save whose parts could not be made leaves no word sure: the next request holds what was kept', async () => {
  const { deps, copy } = (await pausedServer()).other;
  const failures = [new Error('No room is left')];
  const partsOf: typeof deps.partsOf = (workspace) => {
    const failure = workspace?.name === 'Lumen Works' ? failures.pop() : undefined;
    return failure === undefined ? deps.partsOf(workspace) : Promise.reject(failure);
  };
  const saving = await CopyWorkspace.open({ ...deps, partsOf }, copy.held());
  const refusal = await refusalOf(saving.edit((held) => ({ ...held, name: 'Lumen Works' }), LINE));
  await saving.heldAsKept();
  assert.deepEqual([refusal, saving.held()?.name], ['Error: No room is left', 'Lumen Works']);
});

test('the member who came in first is the owner here at once, though nothing is told', async () => {
  const { other } = await pausedServer();
  await other.copy.enter(makeEmail('dana'));
  assert.equal(other.copy.roleOf(makeEmail('dana')), 'owner');
});

test('a demo caught up here is a sure word for the five seconds after it', async () => {
  const store = new MemoryWorkspaces();
  const { calendar, copy, moment } = await openCopy(store);
  await copy.welcome(makeNewcomer());
  store.isTelling = false;
  calendar.demo = '2026-12-05';
  moment.at += 5;
  await copy.caughtUp();
  const before = store.questions;
  moment.at += 4;
  await copy.heldAsKept();
  assert.equal(store.questions, before);
});

test.each([
  { question: 'keepingOf', asked: 1, what: 'whose keeping cannot be asked' },
  { question: 'asKept', asked: 3, what: 'that cannot be read as it was changed' },
] as const)(
  'a workspace $what is an error to each request, never the one before in silence, until it can be',
  async (row) => {
    const { store, one, other, questions } = await pausedServer();
    await one.copy.edit(DANA_OUT, LINE);
    other.moment.at += 5;
    const mend = broken(store, row.question);
    const refusals = [await refusalOf(other.copy.heldAsKept()), await refusalOf(other.copy.heldAsKept())];
    mend();
    await other.copy.heldAsKept();
    assert.deepEqual(refusals, ['Error: The database is gone', 'Error: The database is gone']);
    assert.deepEqual([onTeam(other), questions(), other.failed], [['pm-1'], row.asked, []]);
  },
);

test('a change heard of and not taken up is no sure word any more: the next request asks at once', async () => {
  const { store, one, other } = await pausedServer();
  await one.copy.edit(DANA_OUT, LINE);
  const keepingOf = store.keepingOf.bind(store);
  store.keepingOf = () => Promise.reject(new Error('The database is gone'));
  store.feed.tell('workspace-1');
  await other.copy.settled();
  const refusal = await refusalOf(other.copy.heldAsKept());
  store.keepingOf = keepingOf;
  await other.copy.heldAsKept();
  assert.deepEqual(
    [other.failed, refusal, onTeam(other)],
    [['Error: The database is gone'], 'Error: The database is gone', ['pm-1']],
  );
});

test('a workspace deleted on another server is held no more at the first request later, and an empty copy asks nothing', async () => {
  const { one, other, questions } = await pausedServer();
  await one.copy.remove({ by: 'copy key', name: 'Acme' });
  other.moment.at += 5;
  await other.copy.heldAsKept();
  const asked = questions();
  other.moment.at += 5;
  await other.copy.heldAsKept();
  assert.deepEqual([other.copy.isEmpty(), asked, questions()], [true, 1, 1]);
});

test('a clock set back leaves no word sure: the next request asks', async () => {
  const { one, other } = await pausedServer();
  await one.copy.edit(DANA_OUT, LINE);
  other.moment.at -= 3600;
  await other.copy.heldAsKept();
  assert.deepEqual(onTeam(other), ['pm-1']);
});
