// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Leaving Settings → Connections to sign in to one more workspace, and coming back: to the page and the workspace the
 * choice was made in, wherever the sign-in ended.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AwayChoice } from '../../../src/application/awayChoice.ts';
import { comingBack, leaveToSignIn } from '../../../src/presentation/signInAway.ts';
import { fakeAway, makeAway } from '../../connecting.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { makeAddress } from '../../mounting.ts';
import { makeRefusal, makeSignedInPerson, makeWorkspaceRow } from '../../signingIn.ts';

/** The view and the query of the page the choice was made on. */
const HASH = '#/gantt?settings=connections';

/** Who signed in, by their account. */
const EMAIL = makeEmail('dana');

/** The person's session, by Google or a name. */
const SESSION = { person: makeSignedInPerson({ email: EMAIL }), ways: ['name', 'google'] };

/** The rows with this workspace open. */
function openAt(id: string): ReturnType<typeof makeWorkspaceRow>[] {
  return [makeWorkspaceRow({ id })];
}

/** How the page is come back to: its view, what the sign-in told in its query, and how opening a workspace fails. */
interface Coming {
  readonly hash?: string;
  readonly search?: string;
  readonly failure?: Error | null;
}

/** The page with this choice waiting, a sign-in back on it, over a server that opens every workspace or fails. */
function makeBack(away: AwayChoice | null, { hash = `${HASH}&came=1`, search = '', failure = null }: Coming = {}) {
  const [steps, store, seen]: [string[], ReturnType<typeof fakeAway>, ReturnType<typeof reporter>] = [
    [],
    fakeAway(away),
    reporter(),
  ];
  const source = {
    open: (id: string) => {
      steps.push(`open ${id}`);
      return failure === null ? Promise.resolve(null) : Promise.reject(failure);
    },
  };
  const window = makeAddress(steps, { pathname: '/', search, hash });
  return { steps, store, seen, back: comingBack(window, { store, source, reporter: seen }) };
}

void test('AC5: leaving keeps the choice in this tab and starts the sign-in, to end on its page marked', () => {
  const [steps, store]: [string[], ReturnType<typeof fakeAway>] = [[], fakeAway()];
  leaveToSignIn(makeAddress(steps, { pathname: '/', search: '' }), store)('google', makeAway());
  const page = encodeURIComponent('/#/gantt?settings=connections&came=1');
  assert.deepEqual([store.kept(), steps], [makeAway(), [`go /auth/start/google?page=${page}`]]);
});

void test('AC5: back on the page in the same workspace the choice is taken up, and the mark leaves the address', async () => {
  const { back, steps, store } = makeBack(makeAway());
  const landed = await back.entered(SESSION, openAt('acme-1'), null);
  const came = { hasSignedIn: true, email: EMAIL, workspace: 'acme-1' };
  assert.deepEqual([landed.isLeaving, landed.left], [false, makeAway({ came })]);
  assert.deepEqual([steps, store.kept()], [[`rewrite /${HASH}`], null]);
});

void test('AC5: a sign-in that was refused, or a person who came back by themselves, signed in to nothing', async () => {
  const refused = await makeBack(makeAway()).back.entered(SESSION, openAt('acme-1'), makeRefusal());
  const { back, steps } = makeBack(makeAway(), { hash: HASH });
  const alone = await back.entered(SESSION, openAt('acme-1'), null);
  assert.deepEqual([refused.left?.came?.hasSignedIn, alone.left?.came?.hasSignedIn, steps], [false, false, []]);
});

void test('AC5: an account in no team is told of by its own address, though who was in stays in', async () => {
  const search = `?signIn=No&signInWhy=AccessDenied&signInAccount=${encodeURIComponent(makeEmail('ola'))}`;
  const [marked, alone] = [makeBack(makeAway(), { search }), makeBack(makeAway(), { search, hash: HASH })];
  const { left, isLeaving } = await marked.back.entered(
    SESSION,
    openAt('acme-1'),
    makeRefusal({ kind: 'AccessDenied' }),
  );
  const other = await alone.back.entered(SESSION, openAt('acme-1'), makeRefusal({ kind: 'AccessDenied' }));
  const came = { hasSignedIn: true, email: makeEmail('ola'), workspace: null };
  assert.deepEqual([isLeaving, left?.came, other.left?.came?.hasSignedIn], [false, came, false]);
});

void test('AC5: at a workspace’s own address who signed in is not known by who has the page: no account is named', async () => {
  const session = { ...SESSION, copyAddress: 'https://vikha.local' };
  const { left } = await makeBack(makeAway()).back.entered(session, openAt('acme-1'), null);
  assert.deepEqual(left?.came, { hasSignedIn: true, email: null, workspace: 'acme-1' });
});

void test('AC5: on the copy’s own machine whoever is in by a name, or nobody, signed in with no account to name', async () => {
  const people = [makeSignedInPerson({ email: null }), null];
  const landed = await Promise.all(
    people.map((person) => makeBack(makeAway()).back.entered({ ...SESSION, person }, openAt('acme-1'), null)),
  );
  const came = { hasSignedIn: true, email: null, workspace: 'acme-1' };
  assert.deepEqual(
    landed.map(({ left }) => left?.came),
    [came, came],
  );
});

void test('AC5: a sign-in that opened another workspace goes back to the one before, how it ended kept with the choice', async () => {
  const { back, steps, store } = makeBack(makeAway());
  const { isLeaving, left } = await back.entered(SESSION, openAt('lumen-1'), null);
  const came = { hasSignedIn: true, email: EMAIL, workspace: 'lumen-1' };
  assert.deepEqual([isLeaving, left, store.kept()], [true, null, makeAway({ came })]);
  assert.deepEqual(steps, [`rewrite /${HASH}`, 'open acme-1', `rewrite /${HASH}`, 'reload']);
});

void test('AC5: a workspace that does not open again is reported, and the person stays with the choice let go', async () => {
  const { back, steps, store, seen } = makeBack(makeAway(), { hash: HASH, failure: new Error('HTTP 502') });
  const { isLeaving, left } = await back.entered(SESSION, openAt('lumen-1'), null);
  assert.deepEqual([isLeaving, left, store.kept(), steps], [false, null, null, ['open acme-1']]);
  assert.deepEqual(seen.reports, [['HTTP 502', { action: 'open the workspace signed in from' }]]);
});

void test('AC5: an account in no workspace is led back too, named; with nothing waiting it is told where it is', async () => {
  const [shown, led, none] = [[] as string[], makeBack(makeAway(), { hash: '' }), makeBack(null, { hash: '' })];
  const showing = (who: string) => (): Promise<void> => {
    shown.push(who);
    return Promise.resolve();
  };
  await led.back.outside({ email: makeEmail('ola') }, showing('led'));
  await none.back.outside({ email: makeEmail('ola') }, showing('none'));
  const came = { hasSignedIn: true, email: makeEmail('ola'), workspace: null };
  assert.deepEqual([led.store.kept(), led.steps], [makeAway({ came }), ['open acme-1', `rewrite /${HASH}`, 'reload']]);
  assert.deepEqual([shown, none.steps], [['none'], []]);
});

void test('AC1: the consent window left by an account in none is opened again with no workspace to open first', async () => {
  const away = makeAway({ page: '/connect?state=1', client: null, workspace: null });
  const { back, steps } = makeBack(away, { hash: '' });
  await back.outside({ email: null }, () => Promise.resolve());
  assert.deepEqual(steps, ['rewrite /connect?state=1', 'reload']);
});

void test('AC5: the page tells the way in, where the person is and how to leave, at a workspace’s own address as well', async () => {
  const { back, steps, store } = makeBack(null, { hash: HASH });
  const signing = await back.entered(SESSION, openAt('acme-1'), null);
  signing.leave('google', makeAway());
  assert.deepEqual([signing.way(), signing.here()], ['google', { page: `/${HASH}`, workspace: 'acme-1' }]);
  assert.deepEqual([steps.length, store.kept()], [1, makeAway()]);
  const home = { ...SESSION, copyAddress: 'https://vikha.local' };
  const nameless = await makeBack(null, { hash: HASH }).back.entered({ ...home, person: null }, null, null);
  assert.deepEqual([nameless.way(), nameless.here().workspace, nameless.left], ['google', null, null]);
});

void test('AC5: there is no way in from a page grown too long to come back to, as its address is then', async () => {
  const window = makeAddress([], { pathname: '/', search: '', hash: HASH });
  const deps = { store: fakeAway(), source: { open: () => Promise.resolve(null) }, reporter: reporter() };
  const signing = await comingBack(window, deps).entered(SESSION, openAt('acme-1'), null);
  const before = signing.way();
  Object.assign(window.location, { hash: `${HASH}&find=${'a'.repeat(2048)}` });
  assert.deepEqual([before, signing.way()], ['google', null]);
});
