// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Setting up the copy's own sign-in over HTTP: read, saved on trial, the trial dropped, the client removed; who may,
 * what a body may hold, and the client's secret in no answer.
 *
 * @remarks
 * Called without a socket. A copy on its own machine is entered by name first (Ola, who then owns Acme); who may is
 * asked of the copy Acme and Lumen Works share (`test/sharedCopy.ts`): Nadia owns Acme, its first workspace, Omar
 * administers it, Dana is on its team, Lee owns Lumen Works.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { Services } from '../../src/interface/services.ts';
import { openChangingCopy } from '../changingSignIn.ts';
import { makeEmail } from '../factories.ts';
import { makeCopyClient, makeSessionPerson, stopTheClock } from '../ownSignIn.ts';
import { linesWritten, MACHINE, makeAdministrator, SERVER, sharedCopy } from '../sharedCopy.ts';
import { cookieHeader } from '../signingIn.ts';
import {
  makeSavedView,
  makeSigningIn,
  makeToTry,
  makeView,
  openSettingUp,
  type MemoryClients,
} from '../signInClients.ts';

stopTheClock();

/** The local copy's address by name. */
const HERE = 'https://vikha.local';

/** The four routes, each with the body it takes. */
const ROUTES = [
  [['GET', '/api/copy/sign-in'], undefined],
  [['PUT', '/api/copy/sign-in'], { clientId: 'client-2', secret: 'client-secret-2', audience: 'anyone' }],
  [['DELETE', '/api/copy/sign-in/trial'], undefined],
  [['DELETE', '/api/copy/sign-in'], undefined],
] as const;

/** An answer: its status and its JSON. */
type Read = readonly [number, unknown];

/** A copy on its own machine. */
type Copy = Awaited<ReturnType<typeof openChangingCopy>>;

/** The copy asked by Ola, who entered it by name: each request's status and JSON. */
async function asOla({ send }: Copy): Promise<(method: string, path: string, body?: unknown) => Promise<Read>> {
  const entered = await send({ url: `${HERE}/api/who`, body: { name: 'Ola' } });
  const cookie = cookieHeader(entered.headers.getSetCookie());
  return async (method, path, body) => {
    const answer = await send({ url: `${HERE}${path}`, method, cookie, body });
    return [answer.status, await answer.json()];
  };
}

/** These fields of an answer's JSON. */
function fieldsOf(view: unknown, ...names: readonly string[]): unknown[] {
  const read = new Map<string, unknown>(Object.entries(view ?? {}));
  return names.map((name) => read.get(name));
}

/** The setting up of a shared copy, as its services hold it: `client-1` in use, `client-2` on trial. */
async function sharedSetup(): Promise<{ shared: Pick<Services, 'signInSetup'>; clients: MemoryClients }> {
  const { setup, clients } = await openSettingUp(makeCopyClient());
  await clients.trials.keep(makeToTry(), 'Nadia');
  return { shared: { signInSetup: setup }, clients };
}

/** The answers to the four routes, asked in order by this person of a copy at this host, and the clients left. */
async function allFour(
  who: 'nadia' | 'omar' | 'dana' | 'lee',
  host: string,
): Promise<{ readonly answers: Read[]; readonly left: readonly (string | undefined)[] }> {
  const { shared, clients } = await sharedSetup();
  const { send } = await sharedCopy(host, shared);
  const answers: Read[] = [];
  for (const [what, body] of ROUTES) answers.push(await send(who, what, body));
  return { answers, left: [clients.client?.id, clients.trials.trial?.id] };
}

test('one who entered by name reads the sign-in, saves a client on trial, drops it, and reads none again', async () => {
  const ask = await asOla(await openChangingCopy());
  const answers: Read[] = [];
  for (const [[method, path], body] of ROUTES.slice(0, 3)) answers.push(await ask(method, path, body));
  assert.deepEqual(answers, [
    [200, makeView()],
    [200, makeSavedView('Ola')],
    [200, makeView()],
  ]);
});

test('a client saved beside the one in use changes neither the ways in nor the sessions it gave', async () => {
  const copy = await openChangingCopy(makeCopyClient());
  const ask = await asOla(copy);
  await copy.sessions.begin('sha:secret-1', {
    person: makeSessionPerson(),
    endsAt: 1_800_003_600,
    client: 'client-1',
  });
  const [status, view] = await ask('PUT', '/api/copy/sign-in', ROUTES[1][1]);
  const session: unknown = await (await copy.send({ url: `${HERE}/api/session` })).json();
  const started = await copy.send({ url: `${HERE}/auth/start/google` });
  const client = new URL(started.headers.get('location') ?? '').searchParams.get('client_id');
  assert.deepEqual(
    [status, copy.sessions.kept.size, client, session],
    [200, 1, 'client-1', { error: 'Sign in first', ways: ['google', 'name'], empty: false, names: ['Ola'] }],
  );
  assert.deepEqual(fieldsOf(view, 'inUse'), [makeSigningIn()]);
});

test('the client removed is gone with its trial, and the copy is entered by name again', async () => {
  const copy = await openChangingCopy(makeCopyClient());
  const ask = await asOla(copy);
  await ask('PUT', '/api/copy/sign-in', ROUTES[1][1]);
  const removed = await ask('DELETE', '/api/copy/sign-in');
  assert.deepEqual([removed, copy.own.inUse(), copy.trials.trial], [[200, makeView()], null, null]);
});

test('the secret is in no answer, typed, kept, refused by the provider or in a body that is refused', async () => {
  const copy = await openChangingCopy(makeCopyClient());
  const ask = await asOla(copy);
  copy.provider.refusal = 'The provided client secret is invalid.';
  const answers = [
    await ask('GET', '/api/copy/sign-in'),
    await ask('PUT', '/api/copy/sign-in', ROUTES[1][1]),
    await ask('PUT', '/api/copy/sign-in', { clientId: 'client-2', secret: null, audience: 'company' }),
    await ask('PUT', '/api/copy/sign-in', { clientId: 'client-9', secret: null, audience: 'company' }),
    await ask('PUT', '/api/copy/sign-in', { clientId: 7, secret: 'client-secret-7', audience: 'company' }),
    await ask('PUT', '/api/copy/sign-in', { clientId: 'c', secret: 'client-secret-8', audience: 'team' }),
  ];
  assert.deepEqual(
    [answers.map(([status]) => status), JSON.stringify(answers).includes('client-secret')],
    [[200, 200, 200, 400, 400, 400], false],
  );
  const noSecret = { error: 'Type the secret of this client: none is kept for it', reason: 'no-secret' };
  assert.deepEqual(answers[3], [400, noSecret]);
});

test('a client whose trial failed is dropped as one still to be tried is', async () => {
  const copy = await openChangingCopy();
  const ask = await asOla(copy);
  copy.provider.refusal = 'The provided client secret is invalid.';
  const [, failed] = await ask('PUT', '/api/copy/sign-in', ROUTES[1][1]);
  const dropped = await ask('DELETE', '/api/copy/sign-in/trial');
  assert.deepEqual([fieldsOf(failed, 'state'), dropped, copy.trials.trial], [['failed'], [200, makeView()], null]);
});

test('a client on trial whose secret does not open is dropped as any other; a client in use that nobody tried is no trial', async () => {
  const copy = await openChangingCopy(makeCopyClient({ tested: null }));
  const [ask, lines] = [await asOla(copy), copy.memory.store.log.length];
  const [, untried] = await ask('DELETE', '/api/copy/sign-in/trial');
  const unwritten = copy.memory.store.log.length - lines;
  copy.trials.trial = { ...(await copy.trials.keep(makeToTry(), 'Ola')), secret: () => null };
  const [, closed] = await ask('GET', '/api/copy/sign-in');
  await ask('DELETE', '/api/copy/sign-in/trial');
  assert.deepEqual([fieldsOf(untried, 'state', 'clientId'), unwritten], [['saved', 'client-1'], 0]);
  assert.deepEqual([fieldsOf(closed, 'state', 'clientId'), copy.trials.trial], [['failed', 'client-2'], null]);
  assert.equal(copy.memory.store.log.at(-1)?.summary, 'Google sign-in: trial dropped');
});

test('a body that is not a client is refused and puts nothing on trial', async () => {
  const copy = await openChangingCopy();
  const ask = await asOla(copy);
  const good = { clientId: 'client-2', secret: 'client-secret-2', audience: 'anyone' };
  const bodies = [
    ...[{}, { ...good, clientId: ' ' }, { ...good, secret: '' }, { ...good, audience: 'team' }],
    ...[
      { ...good, company: 'acme.example' },
      { clientId: 'client-2', audience: 'anyone' },
    ],
    ...[{ ...good, clientId: 'c'.repeat(301) }, { ...good, secret: 's'.repeat(301) }, undefined],
  ];
  const answers = await Promise.all(bodies.map((body) => ask('PUT', '/api/copy/sign-in', body)));
  assert.deepEqual([[...new Set(answers.map(([status]) => status))], copy.trials.saves], [[400], 0]);
});

test('the id and the secret are kept without the spaces copied around them', async () => {
  const copy = await openChangingCopy();
  const ask = await asOla(copy);
  await ask('PUT', '/api/copy/sign-in', { clientId: ' client-2\n', secret: '\tclient-secret-2 ', audience: 'anyone' });
  assert.deepEqual(copy.provider.asked, [['client-2', 'client-secret-2']]);
});

for (const [who, name, host, left] of [
  ['on a server a member of the first workspace', 'dana', SERVER, 'this copy'],
  ['on a server an administrator of the first workspace', 'omar', SERVER, 'this copy'],
  ['on a server the owner of another workspace', 'lee', SERVER, 'this copy'],
  ['on its own machine a member', 'dana', MACHINE, 'this copy'],
  ['on its own machine an administrator', 'omar', MACHINE, 'this copy'],
] as const) {
  test(`#430 AC1: ${who} neither reads nor changes the sign-in`, async () => {
    const refused = [403, { error: `Only the owner of ${left} sets up its Google sign-in` }];
    assert.deepEqual(await allFour(name, host), {
      answers: ROUTES.map(() => refused),
      left: ['client-1', 'client-2'],
    });
  });
}

for (const [who, name, host, triedByDana] of [
  ['on a server the copy’s owner', 'nadia', SERVER, 'on'],
  ['on its own machine the owner of the first workspace', 'nadia', MACHINE, 'saved'],
  ['on its own machine the owner of another workspace', 'lee', MACHINE, 'saved'],
] as const) {
  test(`#430 AC1: ${who} sets the sign-in up`, async () => {
    const { answers, left } = await allFour(name, host);
    const states = answers.map(([status, view]) => [status, ...fieldsOf(view, 'state', 'willLinkOwner')]);
    assert.deepEqual(
      [states, left],
      [['saved', 'saved', triedByDana, 'none'].map((state) => [200, state, false]), [undefined, undefined]],
    );
  });
}

test('on its own machine an owner reads of whoever saved and tried the client only when it was them', async () => {
  const [by, at] = ['nadia', '2027-01-15T08:00:00Z'];
  const client = makeCopyClient({ set: { by, at }, tested: { name: by, email: makeEmail(by), at } });
  const readBy = async (who: 'nadia' | 'lee', host: string): Promise<unknown[]> => {
    const { setup } = await openSettingUp(client);
    const { send } = await sharedCopy(host, { signInSetup: setup });
    const [, view] = await send(who, ['GET', '/api/copy/sign-in']);
    return [...fieldsOf(view, 'state', 'setBy', 'setAt'), JSON.stringify(view).includes(makeEmail(by))];
  };
  assert.deepEqual(await readBy('nadia', MACHINE), ['on', by, at, true]);
  assert.deepEqual(await readBy('lee', MACHINE), ['saved', null, at, false]);
});

test('on a server the copy’s owner reads who saved and tried the client, whoever they are', async () => {
  const { setup } = await openSettingUp(makeCopyClient());
  const { send } = await sharedCopy(SERVER, { signInSetup: setup });
  const [, view] = await send('nadia', ['GET', '/api/copy/sign-in']);
  assert.deepEqual(fieldsOf(view, 'state', 'setBy'), ['on', 'Dana']);
});

test('nobody signed in, or entered, and an agent with its key, reach none of the routes', async () => {
  const [open, closed] = [await openChangingCopy(), await openChangingCopy(makeCopyClient())];
  const statuses = async ({ send }: Copy): Promise<number[]> => {
    const asked = ROUTES.map(([[method, path], body]) => send({ url: `${HERE}${path}`, method, body }));
    return (await Promise.all(asked)).map((answer) => answer.status);
  };
  assert.deepEqual([await statuses(open), await statuses(closed)], [Array(4).fill(403), Array(4).fill(401)]);
  assert.deepEqual([open.trials.saves, closed.own.inUse()?.id], [0, 'client-1']);
});

test('a copy whose environment names a sign-in server has none of the routes, for its owner too', async () => {
  const { send } = await sharedCopy(SERVER, { signInSetup: null });
  const answers = await Promise.all(ROUTES.map(([what, body]) => send('nadia', what, body)));
  assert.deepEqual(
    answers,
    ROUTES.map(() => [404, { error: 'Not Found' }]),
  );
});

test('each change is a line in the history of the workspace served, on a server always of the first', async () => {
  const lines = async (who: 'nadia' | 'lee', host: string): Promise<readonly string[]> => {
    const { shared } = await sharedSetup();
    const { send, store, members } = await sharedCopy(host, shared);
    const kept = linesWritten(store);
    await members.keep('lumen-1', { member: makeAdministrator('nadia'), by: makeEmail('lee'), note: '' });
    for (const [[method, path], body] of [...ROUTES, ...ROUTES.slice(2)])
      await send(who, [method, path, 'lumen-1'], body);
    return kept;
  };
  const said = (where: string): string[] =>
    ['client saved', 'trial dropped', 'removed'].map((what) => `${where}: Google sign-in: ${what}`);
  assert.deepEqual(await lines('nadia', SERVER), said(`Acme, ${makeEmail('nadia')}`));
  assert.deepEqual(await lines('lee', MACHINE), said(`Lumen Works, ${makeEmail('lee')}`));
});
