// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window: ClientConsent mounted into `#root` with what the server says about the request in the address,
 * its Allow and Cancel handed the same request on.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ClientConsentProps } from '../../../../design-system/index.d.ts';
import type { ConsentOpened } from '../../../src/application/consent.ts';
import { mountConsent, type ConsentHost } from '../../../src/presentation/consent.ts';
import { makeWorkspaces } from '../../connecting.ts';
import { keptProps, LIGHT_RU, makeSeen, mountedWith, type Look, type Seen as MountSeen } from '../../mounting.ts';

const REQUEST = '?response_type=code&client_id=client-1&state=state-1';

/** What the window did: ClientConsent's props, and what its use cases were given. */
type Seen = MountSeen<ClientConsentProps>;

/** A window at the consent window's address in the viewer's look, `#root` when `hasRoot`, what it does written to `seen`. */
function makeWindow(seen: Seen, hasRoot = true, look: Look = LIGHT_RU): ConsentHost {
  const host = mountedWith(seen, { ClientConsent: keptProps('ClientConsent', seen.props) }, { look, hasRoot });
  return { ...host, location: { search: REQUEST } };
}

/** The consent window's dependencies over `window`, each request its use cases are given written to `seen`. */
function makeDeps(window: ConsentHost, seen: Seen, opened: ConsentOpened | null): Parameters<typeof mountConsent>[0] {
  return {
    window,
    open: (request) => {
      seen.asked.push(`open ${request}`);
      return Promise.resolve(opened);
    },
    allow: (request, { workspace, rights }) => {
      seen.asked.push(`allow ${rights} in ${String(workspace)} ${request}`);
      return Promise.resolve();
    },
    cancel: (request) => {
      seen.asked.push(`cancel ${request}`);
      return Promise.resolve();
    },
  };
}

/** The Acme Agent asking a person of two workspaces, Lumen Works open on the page. */
const ACME: ConsentOpened = {
  client: { kind: 'other', name: 'Acme Agent' },
  workspaces: makeWorkspaces(),
  workspace: 'lumen-1',
};

void test('AC6: the window shows what the server says about the request in its address', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, ACME));
  assert.deepEqual(
    [seen.asked, seen.props[0]?.client, seen.props[0]?.workspaces, seen.props[0]?.workspace],
    [[`open ${REQUEST}`], { kind: 'other', name: 'Acme Agent' }, makeWorkspaces(), 'lumen-1'],
  );
});

void test('AC6: Allow hands the same request, the workspace and the rights chosen on', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, ACME));
  await seen.props[0]?.onAllow({ workspace: 'acme-1', rights: 'propose' });
  assert.deepEqual(seen.asked, [`open ${REQUEST}`, `allow propose in acme-1 ${REQUEST}`]);
});

void test('Cancel hands the same request on', async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen), seen, ACME));
  seen.props[0]?.onCancel?.();
  await Promise.resolve();
  assert.deepEqual(seen.asked, [`open ${REQUEST}`, `cancel ${REQUEST}`]);
});

void test('a request the server refused shows as failed with its reason', async () => {
  const seen: Seen = makeSeen();
  const refused: ConsentOpened = { client: null, workspaces: [], state: 'failed', why: 'Unknown client' };
  await mountConsent(makeDeps(makeWindow(seen), seen, refused));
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
  await assert.rejects(mountConsent(makeDeps(makeWindow(seen, false), seen, ACME)), /The page has no #root/u);
  assert.deepEqual(seen.asked, []);
});

void test("the window is drawn in the viewer's language and theme, the design system's words in it", async () => {
  const seen: Seen = makeSeen();
  await mountConsent(makeDeps(makeWindow(seen, true, { lang: 'uk', theme: 'dark', isSystemDark: false }), seen, ACME));
  assert.deepEqual(
    [seen.attributes, seen.provided.map((props) => ('value' in props ? props.value : null)), seen.rendered.length],
    [['lang=uk', 'data-theme=dark'], [{ lang: 'uk' }], 1],
  );
});
