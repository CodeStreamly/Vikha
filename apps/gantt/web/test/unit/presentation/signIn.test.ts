// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in screen: SignIn mounted into `#root`, its button sent to the server's start of its way, and the reason
 * a sign-in failed shown once and taken out of the address.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttAppProps, SignInProps } from '../../../../design-system/index.d.ts';
import type { Host } from '../../../src/presentation/ganttPage.ts';
import { mountSignIn, startOf, type Address } from '../../../src/presentation/signIn.ts';

/** What the window did: SignIn's props, the addresses it went to and the addresses it rewrote. */
interface Seen {
  readonly props: SignInProps[];
  readonly went: string[];
  readonly rewritten: string[];
  readonly drawn: unknown[];
}

/** A window at the address whose query is `search`, with `#root` when `hasRoot`, what it does written to `seen`. */
function makeWindow(search: string, seen: Seen, hasRoot = true): Host & Address {
  return {
    document: { getElementById: (id) => (hasRoot && id === 'root' ? { id } : null) },
    React: { createElement: (type, props) => type(props) },
    ReactDOM: {
      createRoot: () => ({
        render: (element) => {
          seen.drawn.push(element);
        },
      }),
    },
    Vikha: {
      GanttApp: (props: GanttAppProps) => ({ type: 'GanttApp', props, key: null }),
      SignIn: (props) => {
        seen.props.push(props);
        return { type: 'SignIn', props, key: null };
      },
      GanttSettings: { shared: ({ lang: _lang, theme: _theme, ...shared }) => shared },
    },
    location: {
      search,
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

/** Nothing seen yet. */
const makeSeen = (): Seen => ({ props: [], went: [], rewritten: [], drawn: [] });

void test('the button starts its way at the server', async () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('', seen));
  await seen.props[0]?.onGoogle?.();
  assert.deepEqual(
    [seen.went, seen.props[0]?.error, seen.rewritten, seen.drawn.length],
    [['/auth/start/google'], null, [], 1],
  );
});

void test('a sign-in that came back refused shows its reason and leaves the address clean', () => {
  const seen = makeSeen();
  mountSignIn(makeWindow('?signIn=The%20person%20cancelled', seen));
  assert.deepEqual([seen.props[0]?.error, seen.rewritten], ['The person cancelled', ['/']]);
});

void test('a page without #root is refused', () => {
  assert.throws(() => {
    mountSignIn(makeWindow('', makeSeen(), false));
  }, /The page has no #root/u);
});

void test("a way's start is its own path, the way's name escaped", () => {
  assert.equal(startOf('a b'), '/auth/start/a%20b');
});
