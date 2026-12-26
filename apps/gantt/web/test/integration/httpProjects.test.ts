// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project's names saved over HTTP, as GanttApp's window hands them back: posted over the history they were opened
 * with, answered as the whole project, and a refusal back with the server's reason.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError } from '../../src/application/ports.ts';
import { saveProject, type WindowProject, type WindowProjectChange } from '../../src/application/projects.ts';
import { httpProjects } from '../../src/infrastructure/httpProjects.ts';
import { fieldOf } from '../../src/infrastructure/serverAnswer.ts';
import { fakeServer } from '../fixtures.ts';

/** The website as the window hands it back renamed: its place in the portfolio and its history of one line with it. */
function makeWindowProject(over: Partial<WindowProject> = {}): WindowProject {
  const kept = { priority: 5, team: ['dev-1'], log: [{}] };
  const formerNames = [{ name: 'Acme — Website', until: '2026-12-03' }];
  return { ...kept, id: 'acmewebsite', name: 'Acme Shop', code: 'SHOP', formerNames, ...over };
}

/** The change the window sends, with what it takes for the names before. */
function makeWindowChange(): WindowProjectChange {
  const before = { name: 'Acme — Website' };
  return { action: 'project.edit', by: 'dev-1', comment: 'as the client calls it', summary: 's', before };
}

void test('#459: a rename is posted over the history it was opened with, and the whole project comes back as kept', async () => {
  const log = [{}, {}];
  const server = fakeServer(200, { project: { id: 'acmewebsite', name: 'Acme Shop', code: 'SHOP2', log } });
  const saved = await saveProject(httpProjects(server.fetchFn), makeWindowProject(), makeWindowChange());
  assert.deepEqual(saved, { ...makeWindowProject({ code: 'SHOP2' }), log });
  const [{ name, code, formerNames }, { before: _before, ...change }] = [makeWindowProject(), makeWindowChange()];
  const sent = { project: { name, code, formerNames }, seen: 1, change };
  assert.deepEqual(server.calls, [`POST /api/projects/acmewebsite ${JSON.stringify(sent)}`]);
});

void test('#459: a project with no code and a history the viewer may not read is posted as having none', async () => {
  const server = fakeServer(200, { project: { id: 'site', name: 'Site' } });
  const { action, comment, summary } = makeWindowChange();
  await saveProject(
    httpProjects(server.fetchFn),
    { id: 'site', name: 'Site', formerNames: [] },
    { action, comment, summary },
  );
  const sent = {
    project: { name: 'Site', code: null, formerNames: [] },
    seen: 0,
    change: { action, comment, summary },
  };
  assert.deepEqual(server.calls, [`POST /api/projects/site ${JSON.stringify(sent)}`]);
});

void test('#129: a step put back is posted as its place in the history, over the history it was opened with', async () => {
  const server = fakeServer(200, { project: { id: 'acmewebsite', name: 'Acme — Website' } });
  const { before, ...said } = makeWindowChange();
  const change = { ...said, action: 'project.restore' } as const;
  const saved = await saveProject(httpProjects(server.fetchFn), makeWindowProject(), { ...change, step: 0, before });
  assert.equal(saved.name, 'Acme — Website');
  assert.deepEqual(server.calls, [`POST /api/projects/acmewebsite ${JSON.stringify({ step: 0, seen: 1, change })}`]);
});

/** What a save is refused with when the server answers 422 with this: its text, and what GanttApp reads of it. */
async function refusedWith(body: Readonly<Record<string, unknown>>): Promise<readonly unknown[]> {
  const { fetchFn } = fakeServer(422, { error: 'said by the server', ...body });
  const saving = saveProject(httpProjects(fetchFn), makeWindowProject(), makeWindowChange());
  const refusal: unknown = await saving.catch((error: unknown) => error);
  return ['message', 'kind', 'name', 'holder'].map((key) => fieldOf(refusal, key));
}

void test('#129: a name taken comes with its kind, the name and the project that holds it, where the server tells it', async () => {
  const taken = { kind: 'name-taken', name: 'Lumen' };
  const holder = { name: 'Lumen Works', former: true };
  const bodies = [{ ...taken, holder }, { ...taken, holder: { name: 'Lumen' } }, taken];
  const said = ['said by the server', 'name-taken', 'Lumen'];
  assert.deepEqual(await Promise.all(bodies.map(refusedWith)), [
    [...said, holder],
    [...said, { name: 'Lumen', former: false }],
    [...said, null],
  ]);
});

void test('#129: a step the history does not have comes with its kind; a refusal of no such kind with its reason', async () => {
  const bodies = [{ kind: 'step-gone' }, { kind: 'name-taken' }, { kind: 'other', name: 'Lumen' }];
  const plain = ['said by the server', undefined, 'Error', undefined];
  assert.deepEqual(await Promise.all(bodies.map(refusedWith)), [
    ['said by the server', 'step-gone', 'StepGoneError', undefined],
    plain,
    plain,
  ]);
});

void test('a refused rename is said with the server’s reason, one over a newer history as a conflict', async () => {
  const saving = (status: number, error: string): Promise<unknown> =>
    saveProject(httpProjects(fakeServer(status, { error }).fetchFn), makeWindowProject(), makeWindowChange());
  await assert.rejects(saving(422, '«Shop» is taken by another project'), /taken by another project/);
  await assert.rejects(saving(409, 'The project changed'), ConflictError);
});

void test('a new project is refused with what to do instead, and nothing is sent', async () => {
  const server = fakeServer(200, {});
  const saving = saveProject(httpProjects(server.fetchFn), makeWindowProject({ id: null }), makeWindowChange());
  await assert.rejects(saving, /make it in the tracker/);
  assert.deepEqual(server.calls, []);
});
