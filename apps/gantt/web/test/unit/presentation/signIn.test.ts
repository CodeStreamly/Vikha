// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in screen: SignIn mounted into `#root`, its Google way sent to the server's start of its way, and the reason
 * a sign-in failed shown once and taken out of the address.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SignInProps } from '../../../../design-system/index.d.ts';
import { mountSignIn, startOf } from '../../../src/presentation/signIn.ts';
import { makeEmail } from '../../fixtures.ts';
import { keptProps, makeSeen as makeSeenOf, mountedWith, type Look, type Seen as Drawn } from '../../mounting.ts';
import { makePress } from '../../signingIn.ts';

/** The viewer keeps English and the dark theme. */
const EN_DARK: Look = { lang: 'en', theme: 'dark', isSystemDark: false };

/** What the window did: what it drew with SignIn's props, the addresses it went to and the addresses it rewrote. */
interface Seen extends Drawn<SignInProps> {
  readonly went: string[];
  readonly rewritten: string[];
}

/** A window at this page of the copy, with `#root` when `hasRoot`, what it does written to `seen`. */
function makeWindow(page: string, seen: Seen, hasRoot = true): Parameters<typeof mountSignIn>[0] {
  const window = mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }, { hasRoot, look: EN_DARK });
  const { pathname, search, hash } = new URL(page, 'https://vikha.local');
  return {
    ...window,
    location: {
      pathname,
      search,
      hash,
      assign: (url) => {
        seen.went.push(url);
      },
    },
    history: {
      replaceState: (_state, unused, url) => {
        seen.rewritten.push(`${unused}${url}`);
      },
    },
  };
}

/** Omar's account, at the address of a workspace he is not in. */
const OUTSIDER = { email: makeEmail('omar'), why: 'You are not in the workspace at this address' };

/** Nothing seen yet. */
const makeSeen = (): Seen => ({ ...makeSeenOf<SignInProps>(), went: [], rewritten: [] });

void test('SignIn is given the Google way alone, whose button starts it at the server', async () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/', seen));
  const ways = seen.props[0]?.ways ?? [];
  const google = ways.find((way) => way.id === 'google');
  await (google === undefined ? undefined : google.onStart(makePress()));
  assert.deepEqual(
    [ways.map((way) => way.id), seen.went, seen.props[0]?.error, seen.rewritten, seen.rendered.length],
    [['google'], ['/auth/start/google'], null, [], 1],
  );
});

void test('a sign-in that came back refused shows its reason and leaves the address clean', () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/?signIn=The%20person%20cancelled', seen));
  assert.deepEqual([seen.props[0]?.error, seen.rewritten], ['The person cancelled', ['/']]);
});

void test("#332 AC1: SignIn is drawn in the viewer's language and theme, given it for the switch at the top", () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/', seen));
  assert.deepEqual([seen.props[0]?.lang, seen.attributes], ['en', ['lang=en', 'data-theme=dark']]);
});

void test('#332 AC5: a language chosen is kept in this browser and the page is drawn in it at once', () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/', seen));
  seen.props[0]?.onLang?.('ru');
  assert.deepEqual([seen.saved, seen.rendered.length, seen.props[1]?.lang], [['ru'], 2, 'ru']);
});

void test('a page without #root is refused', () => {
  assert.throws(() => {
    mountSignIn(makeWindow('/', makeSeen(), false));
  }, /The page has no #root/u);
});

void test("a way's start is its own path, the way's name escaped", () => {
  assert.equal(startOf('a b'), '/auth/start/a%20b');
});

void test('a way started from another page of the copy names it, its query whole, so the sign-in ends there', () => {
  assert.equal(
    startOf('google', '/workspace/delete?workspace=lumen-1'),
    '/auth/start/google?page=%2Fworkspace%2Fdelete%3Fworkspace%3Dlumen-1',
  );
});

void test('a sign-in refused on another page shows its reason there, stays on it, and starts again from it', async () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/workspace/delete?workspace=lumen-1&signIn=The%20person%20cancelled', seen));
  const google = seen.props[0]?.ways?.find((way) => way.id === 'google');
  await google?.onStart(makePress());
  assert.deepEqual(
    [seen.props[0]?.error, seen.rewritten, seen.went],
    [
      'The person cancelled',
      ['/workspace/delete?workspace=lumen-1'],
      ['/auth/start/google?page=%2Fworkspace%2Fdelete%3Fworkspace%3Dlumen-1'],
    ],
  );
});

void test('#433 AC5: a sign-in from a link to a page ends on that page', async () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/#/project?item=prj:p1', seen));
  await seen.props[0]?.ways?.find((way) => way.id === 'google')?.onStart(makePress());
  assert.deepEqual(seen.went, ['/auth/start/google?page=%2F%23%2Fproject%3Fitem%3Dprj%3Ap1']);
});

void test('#433 AC5: a sign-in refused on the way to a page leaves the page in the address', () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/?signIn=no#/tasks?item=LW-120&page=1', seen));
  assert.deepEqual([seen.props[0]?.error, seen.rewritten], ['no', ['/#/tasks?item=LW-120&page=1']]);
});

void test('a fragment that names no view of the plan is not sent with a sign-in', async () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/#token-1', seen));
  await seen.props[0]?.ways?.find((way) => way.id === 'google')?.onStart(makePress());
  assert.deepEqual(seen.went, ['/auth/start/google']);
});

void test('#266: on a copy with no workspace yet the screen says who will own it, and nowhere else', () => {
  const [empty, held] = [makeSeen(), makeSeen()];
  mountSignIn(makeWindow('/', empty), { isEmpty: true });
  mountSignIn(makeWindow('/', held), {});
  assert.deepEqual([empty.props[0]?.emptyCopy, 'emptyCopy' in (held.props[0] ?? {})], [true, false]);
});

void test('#385 AC4: an account not in the team is told which one it is, and starts with another', async () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/', seen), { outsider: OUTSIDER });
  await seen.props[0]?.ways?.find((way) => way.id === 'google')?.onStart(makePress());
  assert.deepEqual(
    [seen.props[0]?.refused, seen.props[0]?.error, seen.went],
    [{ email: OUTSIDER.email }, null, ['/auth/start/google']],
  );
});

void test('#385 AC4: a sign-in refused on the way to another account keeps the account shown, with its reason', () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('/?signIn=The%20person%20cancelled', seen), { outsider: OUTSIDER });
  assert.deepEqual([seen.props[0]?.refused, seen.props[0]?.error], [{ email: OUTSIDER.email }, 'The person cancelled']);
});
