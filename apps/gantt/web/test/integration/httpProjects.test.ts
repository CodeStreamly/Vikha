// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project's names saved over HTTP, as GanttApp's window hands them back: posted over the history they were opened
 * with, answered as the whole project, and a refusal back with the server's reason; a project made in Vikha itself, and who
 * is told that they make one.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError, NotConnectedError } from '../../src/application/ports.ts';
import { saveProject, type WindowProject, type WindowProjectChange } from '../../src/application/projects.ts';
import { savePayment } from '../../src/application/payments.ts';
import { httpPayments } from '../../src/infrastructure/httpPayments.ts';
import { httpProjects } from '../../src/infrastructure/httpProjects.ts';
import { fieldOf } from '../../src/infrastructure/serverAnswer.ts';
import { httpSession } from '../../src/infrastructure/httpSession.ts';
import { fakeServer, makePayment } from '../fixtures.ts';
import { makeSignedInPerson } from '../signingIn.ts';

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

/** «Harbor» as the window hands it over new: no id, no code said, its days. */
function makeNewProject(): WindowProject {
  const days = { start: '2026-12-07', deadline: null };
  return { id: null, name: 'Harbor', code: '', own: true, formerNames: [], ...days };
}

/** The change that makes it, which the window asks no reason for. */
const MAKING = { action: 'project.add', comment: '', summary: 'New project «Harbor»' } as const;

void test('#136 AC1: a new project is posted with its days and no history, and comes back with the id it was given', async () => {
  const kept = { ...makeNewProject(), id: 'harbor2', log: [{}] };
  const { formerNames: _names, ...told } = kept;
  const server = fakeServer(200, { project: told });
  const saved = await saveProject(httpProjects(server.fetchFn), makeNewProject(), MAKING);
  assert.deepEqual(saved, { priority: 0, team: [], ...kept });
  const project = '{"name":"Harbor","code":"","formerNames":[],"start":"2026-12-07","deadline":null}';
  assert.deepEqual(server.calls, [`POST /api/projects {"project":${project},"change":${JSON.stringify(MAKING)}}`]);
});

/** Lumen Works's app as the window hands it back picked from the tracker's projects, its code the key. */
function makePicked(over: Partial<WindowProject> = {}): WindowProject {
  const trackerProject = { key: 'LUM', name: 'Lumen App' };
  return { id: null, name: 'Lumen App', code: 'LUM', own: false, formerNames: [], trackerProject, ...over };
}

void test('#729 AC3: a project picked is posted with the tracker’s key and no days, and comes back read from there', async () => {
  const kept = { id: 'lumenapp', name: 'Lumen App', code: 'LUM', trackerProject: { key: 'LUM', name: 'Lumen App' } };
  const server = fakeServer(200, { project: kept });
  const days = { start: '2026-12-07', deadline: null };
  const saved = await saveProject(httpProjects(server.fetchFn), makePicked(days), MAKING);
  assert.deepEqual(saved, { priority: 0, team: [], ...makePicked(days), ...kept });
  const project = '{"name":"Lumen App","code":"LUM","formerNames":[],"tracker":{"key":"LUM"}}';
  assert.deepEqual(server.calls, [`POST /api/projects {"project":${project},"change":${JSON.stringify(MAKING)}}`]);
});

void test('#729 AC5: one taken meanwhile is refused with its kind, and with who has it where the server tells it', async () => {
  const told = [{ holder: 'Pier' }, {}].map(async (holder) => {
    const { fetchFn } = fakeServer(409, { error: 'taken already', kind: 'jira-taken', ...holder });
    const refusal: unknown = await saveProject(httpProjects(fetchFn), makePicked(), MAKING).catch(
      (error: unknown) => error,
    );
    return ['message', 'name', 'kind', 'holder'].map((key) => fieldOf(refusal, key));
  });
  const said = ['taken already', 'TrackerTakenError', 'jira-taken'];
  assert.deepEqual(await Promise.all(told), [
    [...said, 'Pier'],
    [...said, null],
  ]);
});

void test('#136 AC2: a payment under an unknown project is assigned to the one made for it, by the id the server gave it', async () => {
  const payment = makePayment({ id: 'PL-3' });
  const server = fakeServer(200, { project: { id: 'harbor2', name: 'Harbor' }, payment });
  const { id: project } = await saveProject(httpProjects(server.fetchFn), makeNewProject(), MAKING);
  const assigning = { action: 'payment.assign', by: 'dev-1', comment: 'theirs', summary: 's' } as const;
  await savePayment(httpPayments(server.fetchFn), { ...payment, project }, assigning);
  assert.deepEqual(
    server.calls.map((call) => /^POST (\S+) \{"\w+":\{"(?:name|project)":"(\w+)"/u.exec(call)?.slice(1)),
    [
      ['/api/projects', 'Harbor'],
      ['/api/payments/PL-3', 'harbor2'],
    ],
  );
});

void test('#136 AC4: a project made in Vikha is posted with its days when it changes, and one of the tracker without', async () => {
  const server = fakeServer(200, { project: { id: 'harbor' } });
  const store = httpProjects(server.fetchFn);
  const days = { start: '2026-12-14', deadline: '2027-02-26' };
  await saveProject(store, makeWindowProject({ own: true, ...days }), makeWindowChange());
  await saveProject(store, makeWindowProject(days), makeWindowChange());
  assert.deepEqual(
    server.calls.map((call) => /"formerNames":\[.*?\](.*?)\}/u.exec(call)?.[1]),
    [',"start":"2026-12-14","deadline":"2027-02-26"', ''],
  );
});

void test('#136 AC5: a new project’s name another has is refused as at a rename, with its kind', async () => {
  const { fetchFn } = fakeServer(422, { error: 'taken', kind: 'name-taken', name: 'Harbor' });
  const refusal: unknown = await saveProject(httpProjects(fetchFn), makeNewProject(), MAKING).catch(
    (error: unknown) => error,
  );
  assert.deepEqual([fieldOf(refusal, 'kind'), fieldOf(refusal, 'name')], ['name-taken', 'Harbor']);
});

void test('#136 AC6: that a person makes projects is read only when the server says so', async () => {
  const told = [true, false, 'yes', undefined].map(async (newProjects) => {
    const person = { ...makeSignedInPerson(), newProjects };
    const read = await httpSession(fakeServer(200, { person, ways: [] }).fetchFn).read();
    return read.person !== null && 'newProjects' in read.person ? read.person.newProjects : null;
  });
  assert.deepEqual(await Promise.all(told), [true, null, null, null]);
});

/** What the tracker is told to offer: Acme's website, which the workspace reads, and Lumen Works's app. */
function makeOffered(): { account: string; projects: object[] } {
  const acme = { key: 'ACME', name: 'Acme Website', taken: true, project: 'Acme Shop' };
  return { account: 'Pat Lee', projects: [acme, { key: 'LUM', name: 'Lumen App', taken: false }] };
}

void test('#729 AC3: the tracker’s projects are read as the server lists them, until the window is closed', async () => {
  const { signal } = new AbortController();
  const signals: unknown[] = [];
  const { calls, fetchFn } = fakeServer(200, makeOffered());
  const store = httpProjects((path, init) => {
    signals.push(init.signal);
    return fetchFn(path, init);
  });
  assert.deepEqual(await store.offered(signal), makeOffered());
  assert.deepEqual([calls, signals[0] === signal], [['GET /api/tracker/projects'], true]);
});

void test('#729 AC3: the reason the tracker’s projects are not told is the server’s, and a list that is none is refused', async () => {
  const { signal } = new AbortController();
  const read = (status: number, body: object): Promise<unknown> =>
    httpProjects(fakeServer(status, body).fetchFn).offered(signal);
  await assert.rejects(read(422, { error: 'The tracker did not answer. Try again' }), /did not answer/u);
  await assert.rejects(read(409, { error: 'none is connected', reason: 'not-connected' }), NotConnectedError);
  await assert.rejects(read(200, { projects: [] }), /HTTP 200/u);
});

void test('#729 AC3: a project listed without its key, its name or whether it is taken is not read, nor what is no list', async () => {
  const [key, name] = ['LUM', 'Lumen App'];
  const parts = [
    { name, taken: false },
    { key, taken: false },
    { key, name },
    { key, name, taken: 'no' },
  ];
  const answers = [...parts.map((one) => [...makeOffered().projects, one]), 'LUM', undefined].map((projects) =>
    httpProjects(fakeServer(200, { ...makeOffered(), projects }).fetchFn)
      .offered(new AbortController().signal)
      .catch((error: unknown) => (error instanceof Error ? error.message : error)),
  );
  const refused = (await Promise.all(answers)).filter((told) => typeof told === 'string' && told.includes('HTTP 200'));
  assert.equal(refused.length, 6);
});

void test('#729 AC6: who makes projects is read as the ids the server names, and as nobody when it names none so', async () => {
  const told = [['dev-1', 'pm-1'], [], 'dev-1', [7], undefined].map(async (projectMakers) => {
    const person = { ...makeSignedInPerson(), projectMakers };
    const read = await httpSession(fakeServer(200, { person, ways: [] }).fetchFn).read();
    return read.person !== null && 'projectMakers' in read.person ? read.person.projectMakers : null;
  });
  assert.deepEqual(await Promise.all(told), [['dev-1', 'pm-1'], [], null, null, null]);
});
