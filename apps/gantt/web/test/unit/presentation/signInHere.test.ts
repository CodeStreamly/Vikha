// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in on a page of its own: the name or the account, as the copy offers, each ending on this page; or the
 * account on the page named for it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps, SignInWay } from '../../../../design-system/index.d.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { mountSignInHere } from '../../../src/presentation/signInHere.ts';
import { fakeEnter, keptProps, makeAddress, makeSeen, mountedWith } from '../../mounting.ts';
import { CANCELLED, makePress, makeRefusal } from '../../signingIn.ts';

/** What the page did: SignIn's props as last drawn, and each step it took. */
interface Asked {
  readonly props: SignInProps | undefined;
  readonly steps: string[];
}

/** The delete page's query, its workspace named. */
const LUMEN = '?workspace=lumen-1';

/**
 * The page mounted at this query for nobody signed in to a copy that offers these ways and keeps these names, an
 * account's sign-in ending on `page` when given.
 */
function askedOn(
  ways: readonly string[],
  ...[names = [], search = LUMEN, page]: [names?: readonly string[], search?: string, page?: string]
): Asked {
  return askedBy({ person: null, ways, names }, search, page);
}

/** The page mounted at this query for this session, an account's sign-in ending on `page` when given. */
function askedBy(session: PageSession, search = LUMEN, page?: string): Asked {
  const [seen, steps] = [makeSeen<SignInProps>(), [] as string[]];
  const window = {
    ...mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }),
    ...makeAddress(steps, { pathname: '/workspace/delete', search }),
  };
  const enter = fakeEnter(steps);
  mountSignInHere(window, session, page === undefined ? { enter } : { enter, page });
  return { props: seen.props.at(-1), steps };
}

/** The way of this id SignIn was given. */
function wayOf<I extends 'name' | 'google'>(asked: Asked, id: I): Extract<SignInWay, { id: I }> | undefined {
  return asked.props?.ways?.find((way): way is Extract<SignInWay, { id: I }> => way.id === id);
}

/** Google's start, which ends on the delete page with its workspace still named. */
const STARTED = 'go /auth/start/google?page=%2Fworkspace%2Fdelete%3Fworkspace%3Dlumen-1';

void test('a copy on the internet offers the account alone, whose sign-in ends on this page', async () => {
  const asked = askedOn(['google']);
  await wayOf(asked, 'google')?.onStart(makePress());
  assert.deepEqual([asked.props?.ways?.map((way) => way.id), asked.steps], [['google'], [STARTED]]);
});

void test('a copy on its own machine offers the name, which loads this page again once entered', async () => {
  const asked = askedOn(['name']);
  await wayOf(asked, 'name')?.onEnter({ name: 'Nadia' }, makePress());
  assert.deepEqual([asked.props?.ways?.map((way) => way.id), asked.steps], [['name'], ['enter Nadia', 'reload']]);
});

void test('beside the name the account is offered too, and its sign-in ends on this page', async () => {
  const asked = askedOn(['google', 'name']);
  await wayOf(asked, 'google')?.onStart(makePress());
  assert.deepEqual([asked.props?.ways?.map((way) => way.id), asked.steps], [['name', 'google'], [STARTED]]);
});

void test('the names entered in the copy are listed here as on its start', () => {
  assert.deepEqual(wayOf(askedOn(['name'], ['Omar']), 'name')?.names, [{ id: 'Omar', name: 'Omar' }]);
});

void test('beside the name, a sign-in that came back refused shows its reason and leaves the workspace named', () => {
  const { props, steps } = askedOn(['google', 'name'], ['Omar'], `${LUMEN}&${CANCELLED}`);
  assert.deepEqual([props?.error, steps], [makeRefusal(), ['rewrite /workspace/delete?workspace=lumen-1']]);
});

void test('a page that names another to end on starts the account there, and a name still loads the page itself', async () => {
  const page = '/connect?state=state-1';
  const [local, internet] = [askedOn(['google', 'name'], [], LUMEN, page), askedOn(['google'], [], LUMEN, page)];
  await wayOf(local, 'google')?.onStart(makePress());
  await wayOf(local, 'name')?.onEnter({ name: 'Nadia' }, makePress());
  await wayOf(internet, 'google')?.onStart(makePress());
  const started = 'go /auth/start/google?page=%2Fconnect%3Fstate%3Dstate-1';
  assert.deepEqual([local.steps, internet.steps], [[started, 'enter Nadia', 'reload'], [started]]);
});

void test('#266: a copy with no workspace yet says so beside the name and beside the account alike', () => {
  const said = [['name'], ['google'], ['name', 'google']].map(
    (ways) => askedBy({ person: null, ways, names: [], isEmpty: true }).props?.emptyCopy,
  );
  assert.deepEqual([said, askedOn(['name']).props?.emptyCopy], [[true, true, true], undefined]);
});

void test('#385 AC4: on a copy on its own machine who is not in the workspace reads why beside every way in', () => {
  const outsider = { email: null, why: 'You are not in the workspace at this address' };
  const { props } = askedBy({ person: null, ways: ['name', 'google'], names: [], outsider });
  assert.deepEqual(
    [props?.ways?.map((way) => way.id), props?.error, props?.refused],
    [['name', 'google'], { kind: 'not-a-member', message: outsider.why }, undefined],
  );
});

void test('#735: who has just signed out is said by the account’s screen and the name’s alike, and by none when nobody has', () => {
  const said = [['google'], ['name']].map((ways) => {
    const seen = makeSeen<SignInProps>();
    const window = {
      ...mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }),
      ...makeAddress([], { pathname: '/', search: '' }),
    };
    mountSignInHere(window, { person: null, ways, names: [] }, { enter: fakeEnter([]), signedOut: 'Acme' });
    return seen.props[0]?.signedOut;
  });
  assert.deepEqual([said, askedOn(['google']).props?.signedOut], [['Acme', 'Acme'], undefined]);
});
