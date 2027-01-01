// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priorities a project works with saved over HTTP, as its window hands them back, each refusal whole; and what the
 * window lets a person say of a project that Vikha does not keep, refused with nothing sent.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeChoice } from '@vikha/domain/testing';
import { ComingLaterError } from '../../src/application/comingLater.ts';
import { saveProject, type WindowProject, type WindowProjectChange } from '../../src/application/projects.ts';
import { WorkRefusedError } from '../../src/application/workRefusals.ts';
import { httpProjects } from '../../src/infrastructure/httpProjects.ts';
import { fakeServer } from '../fixtures.ts';

/** «Harbor» as its window hands it back, working with `high` and `low`: its place in the portfolio and its team with it. */
function makeHarbor(over: Partial<WindowProject> = {}): WindowProject {
  const kept = { priority: 5, team: ['dev-1'], log: [{}], priorities: makeChoice() };
  return { ...kept, id: 'harbor', name: 'Harbor', own: true, formerNames: [], ...over };
}

/** The change that gives a project its priorities, over none, as the window sends it. */
function makeGiving(over: Partial<WindowProjectChange> = {}): WindowProjectChange {
  return { action: 'priority.give', seen: null, moves: [], by: 'dev-1', comment: '', summary: 's', ...over };
}

/** What the save ends with when the server answers this: the project, or why it was refused, and what was sent. */
async function savedOver(
  status: number,
  body: unknown,
  { project = makeHarbor(), change = makeGiving() }: { project?: WindowProject; change?: WindowProjectChange } = {},
): Promise<{ readonly saved: unknown; readonly calls: readonly string[] }> {
  const { fetchFn, calls } = fakeServer(status, body);
  const saved: unknown = await saveProject(httpProjects(fetchFn), project, change).catch((error: unknown) => error);
  return { saved, calls };
}

void test('AC2: a project’s priorities are posted over the ones it had, with where the tasks of each left out go', async () => {
  const shown = { each: { 'HARBOR-2': { to: 'low' } }, seen: ['HARBOR-1', 'HARBOR-2'] };
  const moves = [{ from: 'normal', to: 'high', n: 2, ...shown }];
  const change = makeGiving({ seen: makeChoice({ ids: ['normal'], first: 'normal' }), moves });
  const { calls } = await savedOver(200, { project: { id: 'harbor', name: 'Harbor' } }, { change });
  const sent = {
    project: { priorities: { ids: ['high', 'low'], first: 'low', notes: {} } },
    seen: { ids: ['normal'], first: 'normal', notes: {} },
    moves,
    change: { action: 'priority.give', by: 'dev-1', comment: '', summary: 's' },
  };
  assert.deepEqual(calls, [`POST /api/projects/harbor ${JSON.stringify(sent)}`]);
});

void test('AC2: a project given its priorities comes back whole, with the choice and the history as they are kept', async () => {
  const kept = { id: 'harbor', name: 'Harbor', priorities: makeChoice({ first: 'high' }), log: [{}, {}] };
  const { saved } = await savedOver(200, { project: kept });
  assert.deepEqual(saved, { ...makeHarbor(), ...kept });
});

void test('AC2: a project that works with all of them again comes back with no choice, whatever its window held', async () => {
  const project = makeHarbor({ priorities: null });
  const kept = { project: { id: 'harbor', name: 'Harbor', own: true } };
  const [all, held] = [await savedOver(200, kept, { project }), await savedOver(200, kept)];
  const { log: _log, ...whole } = project;
  assert.deepEqual([all.saved, held.saved], [whole, whole]);
  assert.match(all.calls.join(), /\{"project":\{"priorities":null\},"seen":null,"moves":\[\]/u);
});

void test('AC4: an answer a project does not work with is refused with every task it is for', async () => {
  const { saved } = await savedOver(422, { error: 'lacking', kind: 'lacks', keys: ['HARBOR-1', 'HARBOR-2'] });
  assert.deepEqual(saved, new WorkRefusedError('lacking', { kind: 'lacks', keys: ['HARBOR-1', 'HARBOR-2'] }));
});

void test('AC6: a project’s tasks or choice changed meanwhile are told by their kind, and a choice of nothing at its field', async () => {
  const [changed, none] = [
    await savedOver(409, { error: 'changed', kind: 'changed' }),
    await savedOver(422, { error: 'none of them', field: 'ids', kind: 'none' }),
  ];
  assert.deepEqual(
    [changed.saved, none.saved],
    [
      new WorkRefusedError('changed', { kind: 'changed' }),
      new WorkRefusedError('none of them', { field: 'ids', kind: 'none' }),
    ],
  );
});

/** What renaming a project, or making one, sends besides who and why. */
const NAMED = { action: 'project.edit', comment: 'as the client calls it', summary: 's' } as const;

void test('a renamed project keeps the priorities it works with, which the server says nothing of', async () => {
  const { saved } = await savedOver(200, { project: { id: 'harbor', name: 'Pier' } }, { change: NAMED });
  assert.ok(typeof saved === 'object' && saved !== null && 'priorities' in saved && 'name' in saved);
  assert.deepEqual([saved.name, saved.priorities], ['Pier', makeChoice()]);
});

void test('pages hidden, a project in presale and a set of types are refused as coming later, and nothing is sent', async () => {
  const making = { ...NAMED, action: 'project.add' } as const;
  const refused = await Promise.all([
    savedOver(200, {}, { project: makeHarbor({ pagesOff: ['risks'] }), change: NAMED }),
    savedOver(200, {}, { project: makeHarbor({ id: null, stage: { stage: 'presale' } }), change: making }),
    savedOver(200, {}, { project: makeHarbor({ id: null, workSet: 'w1' }), change: making }),
    savedOver(200, {}, { change: { ...NAMED, action: 'set.give' } }),
  ]);
  const sets = new ComingLaterError('Vikha does not keep sets of types and statuses yet');
  assert.deepEqual(refused, [
    { saved: new ComingLaterError('Vikha does not keep which pages a project hides yet'), calls: [] },
    { saved: new ComingLaterError('Vikha does not keep a project in presale yet'), calls: [] },
    { saved: sets, calls: [] },
    { saved: sets, calls: [] },
  ]);
});

void test('a project already in presale is renamed like any other', async () => {
  const project = makeHarbor({ stage: { stage: 'presale' } });
  const { saved, calls } = await savedOver(200, { project: { name: 'Pier' } }, { project, change: NAMED });
  assert.ok(typeof saved === 'object' && saved !== null && 'name' in saved);
  assert.deepEqual([saved.name, calls.length], ['Pier', 1]);
});

void test('a new running project is made, and comes back whole with nothing of the stage Vikha does not keep', async () => {
  const stage = { stage: 'running', from: '2026-12-07' };
  const project = makeHarbor({ id: null, stage, workSet: null, pagesOff: [] });
  const { saved, calls } = await savedOver(
    200,
    { project: { id: 'pier', name: 'Pier' } },
    { project, change: { ...NAMED, action: 'project.add' } },
  );
  const { log: _log, ...whole } = makeHarbor({ id: 'pier', name: 'Pier' });
  assert.deepEqual(saved, whole);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls.join(), /stage|workSet|pagesOff/u);
});
