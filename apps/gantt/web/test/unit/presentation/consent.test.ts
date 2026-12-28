// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window: ClientConsent mounted into `#root` with what the server says about the request in the address,
 * its Allow and Cancel handed the same request on.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ClientConsentProps } from '../../../../design-system/index.d.ts';
import { ChoiceChangedError, ClientGoneError, type ConsentOpened } from '../../../src/application/consent.ts';
import { mountConsent, type ConsentHost } from '../../../src/presentation/consent.ts';
import { makePlace, makeWorkspaces } from '../../connecting.ts';
import {
  keptProps,
  LIGHT_RU,
  makeAddress,
  makeSeen,
  mountedWith,
  type Look,
  type Seen as MountSeen,
} from '../../mounting.ts';

const REQUEST = '?response_type=code&client_id=client-1&state=state-1';

/** What the window did: ClientConsent's props, and what its use cases were given. */
type Seen = MountSeen<ClientConsentProps>;

/** A window at the consent window's address in the viewer's look, `#root` unless told not, what it does written to `seen`. */
function makeWindow(seen: Seen, setup: { hasRoot?: boolean; look?: Look; search?: string } = {}): ConsentHost {
  const { hasRoot = true, look = LIGHT_RU, search = REQUEST } = setup;
  const host = mountedWith(seen, { ClientConsent: keptProps('ClientConsent', seen.props) }, { look, hasRoot });
  const { location, history } = makeAddress(seen.asked, { pathname: '/mcp/authorize', search });
  return { ...host, location, history };
}

/** The consent window's dependencies over `window`, each request its use cases are given written to `seen`. */
function makeDeps(window: ConsentHost, seen: Seen, opened: ConsentOpened | null): Parameters<typeof mountConsent>[0] {
  return {
    window,
    open: (request, { page, hasSignedIn, stranger }) => {
      seen.asked.push(`open ${request}`);
      if (hasSignedIn) seen.asked.push(`back on ${page}`);
      if (stranger !== null) seen.asked.push(`refused ${stranger}`);
      return Promise.resolve(opened);
    },
    allow: (request, { workspaces }) => {
      seen.asked.push(`allow ${JSON.stringify(workspaces)} ${request}`);
      return Promise.resolve();
    },
    cancel: (request) => {
      seen.asked.push(`cancel ${request}`);
      return Promise.resolve();
    },
    signIn: (way, left) => {
      seen.asked.push(`sign in by ${way} ${JSON.stringify(left)}`);
    },
  };
}

/** The Acme Agent asking a person of two workspaces, Lumen Works open on the page. */
const ACME: ConsentOpened = {
  client: { kind: 'other', name: 'Acme Agent' },
  workspaces: makeWorkspaces(),
  workspace: 'lumen-1',
  way: 'google',
};

/** The address the window is left at once it is opened: the request alone. */
const CLEAN = `rewrite /mcp/authorize${REQUEST}`;

void test('AC6: the window shows what the server says about the request in its address', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, ACME));
  assert.deepEqual(
    [seen.asked, seen.props[0]?.client, seen.props[0]?.workspaces, seen.props[0]?.workspace],
    [[`open ${REQUEST}`, CLEAN], { kind: 'other', name: 'Acme Agent' }, makeWorkspaces(), 'lumen-1'],
  );
});

/** What the design's type of a workspace chosen also asks for, which the server does not take. */
const UNREAD = { client: 'other', person: null, at: '2026-12-03', last: null } as const;

void test('AC6: Allow hands the same request on, with every workspace chosen and the rights in each', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, ACME));
  await seen.props[0]?.onAllow({
    workspaces: [
      { ...UNREAD, id: 'acme-1', rights: 'propose' },
      { ...UNREAD, id: 'lumen-1', rights: 'read' },
    ],
  });
  const chosen = '[{"id":"acme-1","rights":"propose"},{"id":"lumen-1","rights":"read"}]';
  assert.deepEqual(seen.asked, [`open ${REQUEST}`, CLEAN, `allow ${chosen} ${REQUEST}`]);
});

void test('Cancel hands the same request on', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, ACME));
  seen.props[0]?.onCancel?.();
  await Promise.resolve();
  assert.deepEqual(seen.asked, [`open ${REQUEST}`, CLEAN, `cancel ${REQUEST}`]);
});

void test('a request the server refused shows as failed with its reason, and the mark stays for the page read again', async () => {
  const seen: Seen = makeSeen();
  const refused: ConsentOpened = {
    ...ACME,
    ...{ client: null, workspaces: [], state: 'failed', why: 'Unknown client' },
  };
  await mountConsent(makeDeps(makeWindow(seen, { search: `${REQUEST}&came=1` }), seen, refused));
  assert.deepEqual(seen.asked, [`open ${REQUEST}`, `back on /connect${REQUEST}`]);
  assert.deepEqual(
    [seen.props[0]?.state, seen.props[0]?.why, seen.props[0]?.client],
    ['failed', 'Unknown client', null],
  );
});

void test('a person asked to sign in first gets no request drawn over it', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, null));
  assert.deepEqual([seen.asked, seen.props, seen.rendered], [[`open ${REQUEST}`], [], []]);
});

void test('a page without #root is refused before the server is asked', async () => {
  const seen: Seen = makeSeen();
  await assert.rejects(
    mountConsent(makeDeps(makeWindow(seen, { hasRoot: false }), seen, ACME)),
    /The page has no #root/u,
  );
  assert.deepEqual(seen.asked, []);
});

void test("the window is drawn in the viewer's language and theme, the design system's words in it", async () => {
  const seen: Seen = makeSeen();
  await mountConsent(
    makeDeps(makeWindow(seen, { look: { lang: 'uk', theme: 'dark', isSystemDark: false } }), seen, ACME),
  );
  assert.deepEqual(
    [seen.attributes, seen.provided.map((props) => ('value' in props ? props.value : null)), seen.rendered.length],
    [['lang=uk', 'data-theme=dark'], [{ lang: 'uk' }], 1],
  );
});

/** The workspaces chosen, Lumen Works last, as ClientConsent hands them on. */
const BOTH = {
  workspaces: [
    { ...UNREAD, id: 'acme-1', rights: 'propose' as const },
    { ...UNREAD, id: 'lumen-1', rights: 'read' as const },
  ],
};

/** What a sign-in from the window leaves behind of it: Lumen Works asked for, these workspaces signed in to. */
function leftBehind(live: readonly string[]): string {
  const at = { page: `/connect${REQUEST}`, workspace: 'lumen-1', asked: 'lumen-1', client: null };
  const chosen = BOTH.workspaces.map(({ id, rights }) => ({ id, rights }));
  return `sign in by google ${JSON.stringify({ ...at, live, chosen, came: null })}`;
}

void test('AC1: «Sign in» leaves the window with the whole choice kept, to end on the same request', async () => {
  const seen: Seen = makeSeen();
  const workspaces = [makePlace(), makePlace({ id: 'lumen-1', name: 'Lumen Works', expired: true })];
  await mountConsent(makeDeps(makeWindow(seen), seen, { ...ACME, workspaces }));
  await seen.props[0]?.onSignIn?.('lumen-1', BOTH);
  assert.equal(seen.asked.at(-1), leftBehind(['acme-1']));
});

void test('AC1: with no way to sign in from it the window offers none', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, { ...ACME, way: null }));
  assert.deepEqual([seen.props.length, seen.props[0]?.onSignIn], [1, undefined]);
});

void test('AC1: back from a sign-in the request is asked about without what the sign-in told, which leaves the address', async () => {
  const [made, refused]: Seen[] = [makeSeen(), makeSeen()];
  assert.ok(made !== undefined && refused !== undefined);
  await mountConsent(makeDeps(makeWindow(made, { search: `${REQUEST}&came=1` }), made, ACME));
  await mountConsent(makeDeps(makeWindow(refused, { search: `${REQUEST}&came=1&signIn=failed` }), refused, ACME));
  assert.deepEqual(
    [made.asked, refused.asked],
    [
      [`open ${REQUEST}`, `back on /connect${REQUEST}`, CLEAN],
      [`open ${REQUEST}`, CLEAN],
    ],
  );
});

void test('AC1: back from a sign-in that refused an account in no team, the window is told which one it was', async () => {
  const [seen, unmarked]: Seen[] = [makeSeen(), makeSeen()];
  assert.ok(seen !== undefined && unmarked !== undefined);
  const told = 'signIn=No&signInWhy=not-a-member&signInAccount=ola';
  await mountConsent(makeDeps(makeWindow(seen, { search: `${REQUEST}&came=1&${told}` }), seen, ACME));
  await mountConsent(makeDeps(makeWindow(unmarked, { search: `${REQUEST}&${told}` }), unmarked, ACME));
  assert.deepEqual(
    [seen.asked, unmarked.asked],
    [
      [`open ${REQUEST}`, 'refused ola', CLEAN],
      [`open ${REQUEST}`, CLEAN],
    ],
  );
});

void test('AC2: a choice refused because a workspace changed is refused so, and a sign-in then goes by the fresh ones', async () => {
  const seen: Seen = makeSeen();
  const changed = new ChoiceChangedError('The workspaces changed', [
    makePlace({ expired: true }),
    makePlace({ id: 'lumen-1' }),
  ]);
  const deps = { ...makeDeps(makeWindow(seen), seen, ACME), allow: () => Promise.reject(changed) };
  await mountConsent(deps);
  await assert.rejects(seen.props[0]?.onAllow(BOTH) ?? Promise.resolve(), changed);
  await seen.props[0]?.onSignIn?.('lumen-1', BOTH);
  assert.deepEqual([seen.asked.at(-1), seen.props.length], [leftBehind(['lumen-1']), 1]);
});

void test('a client gone while the window was open is said to be gone; any other refusal leaves the window as it is', async () => {
  const [seen, other]: Seen[] = [makeSeen(), makeSeen()];
  assert.ok(seen !== undefined && other !== undefined);
  const gone = new ClientGoneError('This client is not registered with the copy');
  await mountConsent({ ...makeDeps(makeWindow(seen), seen, ACME), allow: () => Promise.reject(gone) });
  await assert.rejects(seen.props[0]?.onAllow(BOTH) ?? Promise.resolve(), gone);
  const refused = new Error('HTTP 500');
  await mountConsent({ ...makeDeps(makeWindow(other), other, ACME), allow: () => Promise.reject(refused) });
  await assert.rejects(other.props[0]?.onAllow(BOTH) ?? Promise.resolve(), refused);
  assert.deepEqual([seen.props.map(({ state }) => state), other.props.length], [[undefined, 'gone'], 1]);
});
