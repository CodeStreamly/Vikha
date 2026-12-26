// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Sessions over HTTP: the session read from `GET /api/session` whether somebody is signed in (200) or not (401), any
 * other answer refused, and signing out through `POST /api/sign-out`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PageSession } from '../../src/application/session.ts';
import { httpSession } from '../../src/infrastructure/httpSession.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';
import { outcomesOf } from '../calls.ts';
import { makePress, makeSignedInPerson, makeTakenBack } from '../signingIn.ts';
import { httpMatch } from '../../src/infrastructure/httpMatch.ts';
import { httpWho } from '../../src/infrastructure/httpWho.ts';

void test('a person signed in is read with the ways, from GET /api/session', async () => {
  const person = makeSignedInPerson();
  const s = fakeServer(200, { person, ways: ['google'] });
  assert.deepEqual(await httpSession(s.fetchFn).read(), { person, ways: ['google'], names: [] });
  assert.deepEqual(s.calls, ['GET /api/session']);
});

void test('a person the team does not list is read with no member', async () => {
  const person = makeSignedInPerson({ member: null });
  assert.deepEqual(await httpSession(fakeServer(200, { person, ways: ['google'] }).fetchFn).read(), {
    person,
    ways: ['google'],
    names: [],
  });
});

void test('#377: a person entered by name is read with no address', async () => {
  const person = makeSignedInPerson({ name: 'Ola', email: null });
  const { person: read } = await httpSession(fakeServer(200, { person, ways: ['name'] }).fetchFn).read();
  assert.deepEqual(read, person);
});

void test('a member who is not the owner is read with their role', async () => {
  const person = makeSignedInPerson({ role: 'member' });
  assert.deepEqual(await httpSession(fakeServer(200, { person, ways: ['google'], empty: false }).fetchFn).read(), {
    person,
    ways: ['google'],
    names: [],
  });
});

void test('nobody signed in (401) is a session with no person, the ways still listed', async () => {
  const s = fakeServer(401, { error: 'Sign in first', ways: ['google'] });
  assert.deepEqual(await httpSession(s.fetchFn).read(), { person: null, ways: ['google'], names: [] });
});

/** What reading the session over a server answering this status and body ends in: `read`, or why it was refused. */
function readOutcome(status: number, body: unknown): Promise<string> {
  return httpSession(fakeServer(status, body).fetchFn)
    .read()
    .then(
      () => 'read',
      (error: unknown) => (error instanceof Error ? error.message : 'other'),
    );
}

void test('any other answer is refused with its status', async () => {
  const answers: [number, unknown][] = [
    [500, { error: 'boom', ways: [] }],
    [200, { ways: ['google'] }],
    [200, { person: { name: 'Dana', email: 7, member: null }, ways: [] }],
    [200, { person: { name: 'Dana', email: 'x', member: 3, role: 'owner' }, ways: [] }],
    [401, { error: 'Sign in first', ways: [7] }],
    [401, { error: 'Enter first', ways: ['name'], empty: false, names: 'Dana' }],
    [401, { error: 'Enter first', ways: ['name'], empty: false, names: ['Dana', 7] }],
    [401, 'not json'],
  ];
  const refusals = await Promise.all(answers.map(([status, body]) => readOutcome(status, body)));
  assert.deepEqual(refusals, [
    'The session could not be read: HTTP 500',
    'The session could not be read: HTTP 200',
    'The session could not be read: HTTP 200',
    'The session could not be read: HTTP 200',
    'The session could not be read: HTTP 401',
    'The session could not be read: HTTP 401',
    'The session could not be read: HTTP 401',
    'The session could not be read: HTTP 401',
  ]);
});

void test('signing out is POST /api/sign-out, done when the server answers 204', async () => {
  const s = fakeServer(204, null);
  await httpSession(s.fetchFn).signOut(makePress().signal);
  assert.deepEqual(s.calls, ['POST /api/sign-out']);
});

void test('#735: a sign-out the server refuses rejects with its sentence, or its status when it says none', async () => {
  const refusals = [fakeServer(503, { error: 'The database is away' }), fakeServer(500, null)];
  const said = await outcomesOf(refusals, ({ fetchFn }) => httpSession(fetchFn).signOut(makePress().signal));
  assert.deepEqual(said, ['The database is away', 'HTTP 500']);
});

void test('#645: signing out, entering and a match are taken back by their signal', async () => {
  const [signals, { signal }] = [[] as unknown[], makeTakenBack()];
  const fetchFn = (_input: string, init: { readonly signal?: AbortSignal }): Promise<never> => {
    signals.push(init.signal);
    return Promise.reject(new Error('aborted'));
  };
  const said = await outcomesOf(
    [
      () => httpSession(fetchFn).signOut(signal),
      () => httpWho(fetchFn).enter('Ola', signal),
      () => httpMatch(fetchFn).keep(null, signal),
    ],
    (ask) => ask(),
  );
  assert.deepEqual(
    [said, signals.map((one) => one === signal)],
    [Array<string>(3).fill('aborted'), [true, true, true]],
  );
});

void test('a person with no role, or a role the page does not know, is refused', async () => {
  const people = [makeSignedInPerson({ name: 'Dana' }), { ...makeSignedInPerson(), role: 'admin' }];
  const refusals = await Promise.all(
    [{ ...people[0], role: undefined }, people[1]].map((person) => readOutcome(200, { person, ways: [] })),
  );
  assert.deepEqual(refusals, ['The session could not be read: HTTP 200', 'The session could not be read: HTTP 200']);
});

void test('#361: an account’s photo is read with the person; an answer whose photo is no text is refused', async () => {
  const person = makeSignedInPerson({ picture: 'https://photos.acme.example/dana.png' });
  const read = await httpSession(fakeServer(200, { person, ways: ['google'] }).fetchFn).read();
  const refused = await readOutcome(200, { person: { ...person, picture: 7 }, ways: [] });
  assert.deepEqual(
    [read.person?.picture, refused],
    ['https://photos.acme.example/dana.png', 'The session could not be read: HTTP 200'],
  );
});

void test('#379 AC1: a local copy nobody entered yet answers its names, the first entered first', async () => {
  const s = fakeServer(401, { error: 'Enter first', ways: ['name'], empty: false, names: ['Dana Reyes', 'Omar'] });
  assert.deepEqual(await httpSession(s.fetchFn).read(), {
    person: null,
    ways: ['name'],
    names: ['Dana Reyes', 'Omar'],
  });
});

void test('#379 AC1: a copy that keeps no name yet, or answers no names at all, is read with none', async () => {
  const bodies = [
    { error: 'Enter first', ways: ['name'], empty: true, names: [] },
    { error: 'Sign in first', ways: ['google'], empty: false },
  ];
  const read = await Promise.all(bodies.map((body) => httpSession(fakeServer(401, body).fetchFn).read()));
  assert.deepEqual(
    read.map((session) => session.names),
    [[], []],
  );
});

void test('#379 AC4: after a sign-out the session lists the copy names again, the person gone', async () => {
  const s = fakeServer(401, { error: 'Sign in first', ways: ['name'], empty: false, names: ['Dana Reyes'] });
  const session = await httpSession(s.fetchFn).read();
  assert.deepEqual([session.person, session.names], [null, ['Dana Reyes']]);
});

void test('#766: where the copy’s own address leads is read with the person and with nobody; what is no text is none', async () => {
  const [lead, person] = ['https://acme.vikha.local', makeSignedInPerson()];
  const read = await Promise.all([
    httpSession(fakeServer(200, { person, ways: ['name'], lead }).fetchFn).read(),
    httpSession(fakeServer(401, { error: 'Enter first', ways: ['name'], lead }).fetchFn).read(),
    httpSession(fakeServer(401, { error: 'Enter first', ways: ['name'], lead: 7 }).fetchFn).read(),
  ]);
  assert.deepEqual(
    read.map((session) => ('lead' in session ? session.lead : 'none')),
    [lead, lead, 'none'],
  );
});

void test('#385 AC5: at an address no workspace has, the session is nobody’s, naming the copy’s address', async () => {
  const body = { error: 'There is no workspace at this address', reason: 'no-workspace', home: 'https://vikha.local' };
  const session = await httpSession(fakeServer(404, body).fetchFn).read();
  assert.deepEqual(session, { person: null, ways: [], names: [], home: 'https://vikha.local' });
});

void test('#385 AC5: any other 404, or one that names no address of the copy, is refused with its status', async () => {
  const answers = [{ error: 'Not Found' }, { reason: 'no-workspace' }, { reason: 'gone', home: 'https://vikha.local' }];
  const refusals = await Promise.all(answers.map((body) => readOutcome(404, body)));
  assert.deepEqual(refusals, Array<string>(3).fill('The session could not be read: HTTP 404'));
});

void test('#266: a copy with no workspace yet says so with its session, and any other says nothing of it', async () => {
  const bodies = [true, false, 'yes'].map((empty) => ({ error: 'Sign in first', ways: ['google'], empty }));
  const read = await Promise.all(bodies.map((body) => httpSession(fakeServer(401, body).fetchFn).read()));
  const nobody = { person: null, ways: ['google'], names: [] };
  assert.deepEqual(read, [{ ...nobody, isEmpty: true }, nobody, nobody]);
});

void test('#385 AC4: a person not in the workspace at the address is nobody there, told as whom and why', async () => {
  const refused = { error: 'You are not in the workspace at this address', reason: 'not-a-member', ways: ['google'] };
  const bodies = [{ ...refused, email: makeEmail('omar') }, { ...refused, email: null }, refused];
  const read = await Promise.all(bodies.map((body) => httpSession(fakeServer(403, body).fetchFn).read()));
  const nobody = { person: null, ways: ['google'], names: [] };
  assert.deepEqual(
    read,
    [makeEmail('omar'), null, null].map((email) => ({ ...nobody, outsider: { email, why: refused.error } })),
  );
});

/**
 * The server's answer to an account that is in no workspace: Omar's, who may make none here; `over` changes some of it.
 */
function makeInNone(over: object = {}): object {
  const told = { error: 'This account is in no workspace', reason: 'no-workspace', add: false };
  return { ...told, account: { name: 'Omar', email: makeEmail('omar') }, ways: ['google'], ...over };
}

void test('#388 AC4: an account in no workspace is nobody, told who it is and whether it may make one', async () => {
  const bodies = [makeInNone(), makeInNone({ add: true, ways: ['google', 'name'], names: ['Ola'] })];
  const read = await Promise.all(bodies.map((body) => httpSession(fakeServer(403, body).fetchFn).read()));
  const waiting = { name: 'Omar', email: makeEmail('omar') };
  assert.deepEqual(read, [
    { person: null, ways: ['google'], names: [], waiting: { ...waiting, canAdd: false } },
    { person: null, ways: ['google', 'name'], names: ['Ola'], waiting: { ...waiting, canAdd: true } },
  ]);
});

void test('#388 AC4: an account in no workspace the server does not name in full is plainly nobody', async () => {
  const odd = [{ account: null }, { account: { name: 'Omar', email: 7 } }, { account: { email: 'x' } }, { add: 'yes' }];
  const read = await Promise.all(odd.map((part) => httpSession(fakeServer(403, makeInNone(part)).fetchFn).read()));
  assert.deepEqual(read, Array<object>(4).fill({ person: null, ways: ['google'], names: [] }));
});

void test('#386 AC1: a name in no workspace has no address', async () => {
  const name = { account: { name: 'Ola', email: null }, ways: ['name'], names: ['Ola'], add: true };
  const read = await httpSession(fakeServer(403, makeInNone(name)).fetchFn).read();
  const waiting = { name: 'Ola', email: null, canAdd: true };
  assert.deepEqual(read, { person: null, ways: ['name'], names: ['Ola'], waiting });
});

void test('#388 AC4: an account in none is told so by a 403 alone, never at an address no workspace has', async () => {
  assert.equal(await readOutcome(404, makeInNone()), 'The session could not be read: HTTP 404');
});

void test('#766 AC3: an account in none told the copy’s address at a workspace’s is still that account, and keeps it', async () => {
  const session = await httpSession(fakeServer(403, makeInNone({ home: 'https://vikha.local' })).fetchFn).read();
  const told = ['home' in session, session.copyAddress, session.waiting?.email];
  assert.deepEqual(told, [false, 'https://vikha.local', makeEmail('omar')]);
});

void test('#385 AC4: one is told not in the workspace by a 403 alone; a 401 that says so is plainly nobody', async () => {
  const body = { error: 'Sign in first', reason: 'not-a-member', ways: ['google'] };
  const session = await httpSession(fakeServer(401, body).fetchFn).read();
  assert.deepEqual(session, { person: null, ways: ['google'], names: [] });
});

/** The session read from an answer with this status and body, where an account signs in. */
function answered(status: number, body: object): Promise<PageSession> {
  return httpSession(fakeServer(status, { ways: ['google'], ...body }).fetchFn).read();
}

void test('whoever is not the copy’s owner is read as told so, in a workspace or in none', async () => {
  const person = makeSignedInPerson();
  const inNone = { reason: 'no-workspace', account: { name: 'Omar', email: makeEmail('omar') }, add: false };
  assert.deepEqual(
    [
      (await answered(200, { person, copyOwner: false })).isCopyOwner,
      (await answered(403, { ...inNone, copyOwner: false })).isCopyOwner,
    ],
    [false, false],
  );
});

void test('an answer that says nothing of the copy’s owner, or not plainly, is read as saying nothing', async () => {
  const person = makeSignedInPerson();
  const said = await Promise.all(
    [{}, { copyOwner: true }, { copyOwner: null }, { copyOwner: 'false' }, { copyOwner: 0 }].map((owner) =>
      answered(200, { person, ...owner }),
    ),
  );
  assert.deepEqual(
    said.map((session) => 'isCopyOwner' in session),
    [false, false, false, false, false],
  );
});

void test('#385 AC4: a refusal for another reason is no session, and is told by its status', async () => {
  const other = { error: 'This request came from another address', ways: ['google'] };
  assert.equal(await readOutcome(403, other), 'The session could not be read: HTTP 403');
});

void test('#709: a session at a workspace’s address is read with the copy’s own, as text, and is not one at nobody’s', async () => {
  const [person, ways] = [makeSignedInPerson(), ['google']];
  const read: PageSession[] = [];
  for (const home of ['https://vikha.local', 7]) {
    read.push(await httpSession(fakeServer(200, { person, ways, home }).fetchFn).read());
  }
  const plain = { person, ways, names: [] };
  assert.deepEqual(read, [{ ...plain, copyAddress: 'https://vikha.local' }, plain]);
});
