// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in on the workspace's delete page: the name or the account, as the copy offers, each ending on this page.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps, SignInWay } from '../../../../design-system/index.d.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { mountSignInHere } from '../../../src/presentation/signInHere.ts';
import { keptProps, makeSeen, mountedWith } from '../../mounting.ts';

/** What the page did: SignIn's props as last drawn, and each step it took. */
interface Asked {
  readonly props: SignInProps | undefined;
  readonly steps: string[];
}

/** The page mounted for nobody signed in to a copy that offers these ways and keeps these names. */
function askedOn(ways: readonly string[], names: readonly string[] = []): Asked {
  const [seen, steps] = [makeSeen<SignInProps>(), [] as string[]];
  const session: PageSession = { person: null, ways, names };
  const window = {
    ...mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }),
    location: {
      ...{ pathname: '/workspace/delete', search: '?workspace=lumen-1' },
      assign: (url: string) => steps.push(`go ${url}`),
      reload: () => steps.push('reload'),
    },
    history: { replaceState: () => steps.push('rewritten') },
  };
  mountSignInHere(window, session, (name) => {
    steps.push(`enter ${name}`);
    return Promise.resolve(null);
  });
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
  await wayOf(asked, 'google')?.onStart();
  assert.deepEqual([asked.props?.ways?.map((way) => way.id), asked.steps], [['google'], [STARTED]]);
});

void test('a copy on its own machine offers the name, which loads this page again once entered', async () => {
  const asked = askedOn(['name']);
  await wayOf(asked, 'name')?.onEnter({ name: 'Nadia' });
  assert.deepEqual([asked.props?.ways?.map((way) => way.id), asked.steps], [['name'], ['enter Nadia', 'reload']]);
});

void test('beside the name the account is offered too, and its sign-in ends on this page', async () => {
  const asked = askedOn(['google', 'name']);
  await wayOf(asked, 'google')?.onStart();
  assert.deepEqual([asked.props?.ways?.map((way) => way.id), asked.steps], [['name', 'google'], [STARTED]]);
});

void test('the names entered in the copy are listed here as on its start', () => {
  const { props } = askedOn(['name'], ['Omar']);
  assert.deepEqual(
    props?.workspaces?.map((one) => one.name),
    ['Omar'],
  );
});
