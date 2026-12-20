// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person signed in as GanttApp shows them (#245): who enters changes, and the workspace switcher filled with every
 * workspace the browser entered, its switch, its «Add» and its way back in for a sign-in that ran out.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchProps } from '../../../src/presentation/match.ts';
import { whoProps } from '../../../src/presentation/signedIn.ts';
import { switcherOf } from '../../../src/presentation/switcher.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import {
  fakeWorkspaceSource,
  makeMatchOffer,
  makeSignedInHere,
  makeSwitcherHere,
  makeTwoWorkspaceRows,
  makeWorkspaceRow,
} from '../../signingIn.ts';

void test('AC1: every workspace the browser entered is listed with its name, sign-in and role, the open one current', () => {
  const rows = makeTwoWorkspaceRows();
  const props = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) }));
  assert.deepEqual(
    [props.workspace, props.workspaces],
    [
      'ws-1',
      [
        { id: 'ws-1', name: 'Acme', logo: null, email: 'dana@acme.example', role: 'owner' },
        { id: 'ws-2', name: 'Lumen Works', logo: null, email: 'Dana', role: 'member' },
      ],
    ],
  );
});

void test('AC3: a workspace whose sign-in ran out stays listed, marked so, with no role', () => {
  const rows = [makeWorkspaceRow({ current: false }), makeWorkspaceRow({ id: 'ws-2', role: null, current: true })];
  const expired = makeWorkspaceRow({ id: 'ws-3', name: 'Lumen Works', role: null, current: false, expired: true });
  const props = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows: [...rows, expired] }) }));
  assert.deepEqual(
    [props.workspace, props.workspaces?.[1], props.workspaces?.[2]],
    [
      'ws-2',
      { id: 'ws-2', name: 'Acme', logo: null, email: 'dana@acme.example' },
      { id: 'ws-3', name: 'Lumen Works', logo: null, email: 'dana@acme.example', expired: true },
    ],
  );
});

void test('a list where no workspace is open marks none as current', () => {
  const props = whoProps(
    makeSignedInHere({ switcher: makeSwitcherHere({ rows: [makeWorkspaceRow({ current: false })] }) }),
  );
  assert.equal(props.workspace, '');
});

void test('AC2 and AC4: picking a workspace, «Add» and signing in again go to the switcher the page was given', () => {
  const heard: string[] = [];
  const switcher = makeSwitcherHere({
    onSwitch: (id) => heard.push(`switch ${id}`),
    onAdd: () => heard.push('add'),
    onSignIn: (id) => heard.push(`sign in ${id}`),
  });
  const props = whoProps(makeSignedInHere({ switcher }));
  props.onWorkspace?.('ws-2');
  props.onAddWorkspace?.();
  props.onSignIn?.('ws-3');
  assert.deepEqual(heard, ['switch ws-2', 'add', 'sign in ws-3']);
});

void test('a copy with no account to sign in again with offers no way back in', () => {
  assert.equal('onSignIn' in whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ onSignIn: null }) })), false);
});

void test('a list that could not be read, or is empty, still shows the workspace here, to sign out of', () => {
  const [unread, empty] = [null, []].map((rows) =>
    whoProps(makeSignedInHere({ role: 'member', switcher: makeSwitcherHere({ rows }) })),
  );
  assert.deepEqual(
    [unread?.workspace, unread?.workspaces, empty?.workspace, empty?.workspaces?.length],
    ['here', [{ id: 'here', name: 'vikha.local', logo: null, email: makeEmail(), role: 'member' }], 'here', 1],
  );
});

void test('a person signed in who is in the team enters changes as themself, and signs out from the switcher', () => {
  const signOut = (): void => undefined;
  const props = whoProps(makeSignedInHere({ member: 'dev-1', onSignOut: signOut }));
  assert.deepEqual([props.author, props.onSignOut], ['dev-1', signOut]);
});

void test('a person signed in whom the team does not list is asked who they are, and can still sign out', () => {
  const props = whoProps(makeSignedInHere({ member: null }));
  assert.deepEqual(['author' in props, typeof props.onSignOut], [false, 'function']);
});

void test('the person who entered carries who they are in the tracker to the workspace menu, and nothing without it', () => {
  const tracker = matchProps(makeMatchOffer({ current: 'pm-1' }), () => Promise.resolve());
  const [matched, unmatched] = [whoProps(makeSignedInHere({ tracker })), whoProps(makeSignedInHere())];
  assert.deepEqual([matched.match?.tracker, matched.match?.current, 'match' in unmatched], ['Trackly', 'pm-1', false]);
});

void test('with nobody signed in the page names no author, so GanttApp asks, and offers no workspace', () => {
  assert.deepEqual(whoProps(null), {});
});

/**
 * A window in this language whose words are their keys, and a server that opens and adds (or refuses both), every
 * step kept, each redraw too.
 */
function makeSwitcherWorld(lang: 'en' | 'uk', refusal: Error | null = null) {
  const { source, steps } = fakeWorkspaceSource([], refusal);
  const window = {
    Vikha: {
      GanttSettings: { load: () => ({ lang }) },
      GanttI18n: { make: (made: string) => ({ t: (key: string) => `${made}:${key}` }) },
    },
  };
  const switching = { source, reporter: reporter(), reload: () => steps.push('reload') };
  const start = (way: string): void => void steps.push(`start ${way}`);
  const redraw = (): void => void steps.push('redraw');
  return { steps, at: { switching, ways: [], window, start, redraw } };
}

void test('AC2: picking a workspace opens it at the server, then the page reloads onto it', async () => {
  const world = makeSwitcherWorld('en');
  const rows = [makeWorkspaceRow()];
  const switcher = switcherOf(rows, world.at);
  switcher.onSwitch('ws-2');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([switcher.rows, switcher.opening(), world.steps], [rows, 'ws-2', ['redraw', 'open ws-2', 'reload']]);
});

void test('AC4: «Add» makes a workspace named with the design system’s «New workspace» in the viewer’s language', async () => {
  const world = makeSwitcherWorld('uk');
  switcherOf(null, world.at).onAdd();
  await Promise.resolve();
  assert.deepEqual(world.steps, ['redraw', 'add uk:ws.add', 'reload']);
});

void test('AC3: a sign-in that ran out leads to signing in with the account again, where the copy offers it', () => {
  const world = makeSwitcherWorld('en');
  const [withAccount, byNameOnly] = [
    switcherOf(null, { ...world.at, ways: ['name', 'google'] }),
    switcherOf(null, { ...world.at, ways: ['name'] }),
  ];
  withAccount.onSignIn?.('ws-3');
  assert.deepEqual([world.steps, byNameOnly.onSignIn], [['start google'], null]);
});

void test('#359: while a workspace opens, the switcher says which one, drawn again at once', () => {
  const world = makeSwitcherWorld('en');
  const switcher = switcherOf([makeWorkspaceRow()], world.at);
  const before = whoProps(makeSignedInHere({ switcher })).switching;
  switcher.onSwitch('ws-2');
  const during = whoProps(makeSignedInHere({ switcher })).switching;
  assert.deepEqual([before, during, world.steps], [null, 'ws-2', ['redraw', 'open ws-2']]);
});

void test('#359: while «Add» makes a workspace, the switcher shows one opening', () => {
  const world = makeSwitcherWorld('en');
  const switcher = switcherOf(null, world.at);
  switcher.onAdd();
  assert.equal(whoProps(makeSignedInHere({ switcher })).switching, 'new');
});

void test('#359: a switch or an add the server refuses stops showing one opening, drawn again, the page kept', async () => {
  const world = makeSwitcherWorld('en', new Error('Enter first'));
  const switcher = switcherOf(null, world.at);
  switcher.onSwitch('ws-2');
  await new Promise((resolve) => setImmediate(resolve));
  const afterSwitch = switcher.opening();
  switcher.onAdd();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    [afterSwitch, switcher.opening(), world.steps],
    [null, null, ['redraw', 'open ws-2', 'redraw', 'redraw', 'add en:ws.add', 'redraw']],
  );
});

void test('#360: the switcher’s head and the page name the company of the workspace open, as the list says', () => {
  const rows = [makeWorkspaceRow({ current: false }), makeWorkspaceRow({ id: 'ws-2', name: 'Lumen Works' })];
  const props = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) }));
  assert.deepEqual(props.company, { name: 'Lumen Works', logo: null, accent: null });
});

void test('#360: with the list unread, or no workspace open, the page names no company, as before', () => {
  const [unread, noneOpen] = [null, [makeWorkspaceRow({ current: false })]].map((rows) =>
    whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) })),
  );
  assert.deepEqual([unread?.company, noneOpen?.company], [undefined, undefined]);
});

void test('#361: the side menu and Settings name the person signed in, with their photo, never the tracker match', () => {
  const tracker = matchProps(makeMatchOffer({ current: 'pm-1' }), () => Promise.resolve());
  const [byName, byAccount] = [
    whoProps(makeSignedInHere({ name: 'Nadia', tracker })),
    whoProps(makeSignedInHere({ picture: 'https://photos.acme.example/dana.png' })),
  ];
  assert.deepEqual(
    [byName.account, byAccount.account],
    [
      { name: 'Nadia', email: 'dana@acme.example', picture: null },
      { name: 'Dana Reyes', email: 'dana@acme.example', picture: 'https://photos.acme.example/dana.png' },
    ],
  );
});
