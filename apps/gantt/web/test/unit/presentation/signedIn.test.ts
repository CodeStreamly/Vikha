// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person signed in as GanttApp shows them (#245): who enters changes, and the workspace switcher filled with every
 * workspace the browser entered, its switch, its «Add» and its way back in for a sign-in that ran out.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { whoProps } from '../../../src/presentation/signedIn.ts';
import { switcherOf } from '../../../src/presentation/switcher.ts';
import { reporter } from '../../fixtures.ts';
import { makeIcon } from '../../settingUp.ts';
import {
  fakeWorkspaceSource,
  makeRanOutRow,
  makeRights,
  makeSignedInHere,
  makeSwitcherHere,
  makeTwoWorkspaceRows,
  makeWorkspaceRow,
} from '../../signingIn.ts';

/** What a row says of a workspace the person is alone in, in last on 7 December. */
const ALONE = { members: 1, lastIn: '2026-12-07' };

void test('AC1: every workspace the browser entered is listed with its name, sign-in and role, the open one current', () => {
  const rows = makeTwoWorkspaceRows();
  const props = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) }));
  assert.deepEqual(
    [props.workspace, props.workspaces],
    [
      'ws-1',
      [
        { id: 'ws-1', name: 'Acme', logo: null, email: rows[0]?.email, role: 'owner', ...ALONE },
        {
          id: 'ws-2',
          name: 'Lumen Works',
          logo: null,
          email: null,
          person: 'Dana',
          role: 'member',
          members: 4,
          lastIn: '2026-12-03',
        },
      ],
    ],
  );
});

void test('AC3: a workspace whose sign-in ran out stays listed, marked so, with no role', () => {
  const other = makeWorkspaceRow({ current: false });
  const open = makeWorkspaceRow({ id: 'ws-2', role: null, current: true });
  const expired = makeRanOutRow({ id: 'ws-3', name: 'Lumen Works' });
  const props = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows: [other, open, expired] }) }));
  assert.deepEqual(
    [props.workspace, props.workspaces?.[1], props.workspaces?.[2]],
    [
      'ws-2',
      { id: 'ws-2', name: 'Acme', logo: null, email: open.email, ...ALONE },
      { id: 'ws-3', name: 'Lumen Works', logo: null, email: expired.email, expired: true },
    ],
  );
});

void test('#392 AC1, AC2: a workspace the copy gives an address is listed with its full link, one without it with none', () => {
  const [acme, lumen] = makeTwoWorkspaceRows();
  const rows = [acme, lumen].flatMap((row) => row ?? []);
  const linked = rows.map((row) => (row.id === 'ws-1' ? { ...row, url: 'https://acme.vikha.local' } : row));
  const { workspaces } = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows: linked }) }));
  assert.deepEqual(
    workspaces?.map((one) => ('url' in one ? one.url : 'none')),
    ['https://acme.vikha.local', 'none'],
  );
});

void test('a list where no workspace is open marks none as current', () => {
  const props = whoProps(
    makeSignedInHere({ switcher: makeSwitcherHere({ rows: [makeWorkspaceRow({ current: false })] }) }),
  );
  assert.equal(props.workspace, '');
});

void test('#464: GanttApp is told the open workspace is the copy’s last one, and no longer once another is beside it', () => {
  const lasts = [true, false, undefined].map((last) => {
    const rows = [makeWorkspaceRow(last === undefined ? {} : { last })];
    return whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) })).workspaceLast;
  });
  assert.deepEqual(lasts, [true, false, undefined]);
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
  const here = makeSignedInHere({ role: 'member' });
  const [unread, empty] = [null, []].map((rows) => whoProps({ ...here, switcher: makeSwitcherHere({ rows }) }));
  assert.deepEqual(
    [unread?.workspace, unread?.workspaces, empty?.workspace, empty?.workspaces?.length],
    ['here', [{ id: 'here', name: 'vikha.local', logo: null, email: here.email, role: 'member' }], 'here', 1],
  );
});

void test('a person signed in who is in the team enters changes as themself, and signs out from their own menu', () => {
  const signOut = (): Promise<void> => Promise.resolve();
  const props = whoProps(makeSignedInHere({ member: 'dev-1', onSignOut: signOut }));
  assert.deepEqual([props.author, props.onSignOut], ['dev-1', signOut]);
});

void test('a person signed in whom the team does not list is asked who they are, and can still sign out', () => {
  const props = whoProps(makeSignedInHere({ member: null }));
  assert.deepEqual(['author' in props, typeof props.onSignOut], [false, 'function']);
});

void test('#457: whoever entered is handed their own row, on the team or off it, whatever their part in it', () => {
  const rights = makeRights({ role: 'client', access: { projects: ['site'] } });
  const [onTeam, offTeam] = [makeSignedInHere({ rights }), makeSignedInHere({ rights, member: null })];
  const row = { role: 'client', access: { projects: ['site'] }, state: 'active' };
  assert.deepEqual(
    [whoProps(onTeam).member, whoProps(offTeam).member],
    [
      { ...row, person: 'dev-1' },
      { ...row, person: null, email: offTeam.email },
    ],
  );
});

void test('#136 AC6: a project of their own is offered only to one the server says makes them', () => {
  const [may, mayNot] = [makeSignedInHere({ newProjects: true }), makeSignedInHere()];
  assert.deepEqual([whoProps(may).newProjects, whoProps(mayNot).newProjects], [true, false]);
});

void test('#729 AC6: whom to ask for a project is told as the server names them, and left out when it names nobody', () => {
  const [told, untold] = [makeSignedInHere({ projectMakers: ['pm-1'] }), makeSignedInHere()];
  assert.deepEqual([whoProps(told).projectMakers, 'projectMakers' in whoProps(untold)], [['pm-1'], false]);
});

void test('#453: a sign-in they came back from refused is one failed message over the plan; none, no message', () => {
  const [refused, fine] = [whoProps(makeSignedInHere({ refusal: () => 'Cancelled' })), whoProps(makeSignedInHere())];
  assert.deepEqual([refused.notice, 'notice' in fine], [{ id: 'signIn', text: 'Cancelled', kind: 'failed' }, false]);
});

void test('with nobody signed in the page names no author, so GanttApp asks, and offers no workspace', () => {
  assert.deepEqual(whoProps(null), {});
});

/**
 * A server that opens and adds (or refuses both), every step kept, each redraw too.
 */
function makeSwitcherWorld(refusal: Error | null = null) {
  const { source, steps } = fakeWorkspaceSource([], refusal);
  const switching = {
    source,
    reporter: reporter(),
    reload: () => steps.push('reload'),
    go: (url: string) => steps.push(`go ${url}`),
  };
  const start = (way: string): void => void steps.push(`start ${way}`);
  const redraw = (): void => void steps.push('redraw');
  const add = (): void => void steps.push('steps');
  return { steps, at: { switching, session: { ways: [] }, start, add, redraw } };
}

void test('AC2: picking a workspace opens it at the server, then the page reloads onto it', async () => {
  const world = makeSwitcherWorld();
  const rows = [makeWorkspaceRow()];
  const switcher = switcherOf(() => rows, world.at);
  switcher.onSwitch('ws-2');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([switcher.rows, switcher.opening(), world.steps], [rows, 'ws-2', ['redraw', 'open ws-2', 'reload']]);
});

void test('#386 AC1: «Add» opens the steps of making a workspace, and makes none itself', () => {
  const world = makeSwitcherWorld();
  switcherOf(() => null, world.at).onAdd?.();
  assert.deepEqual(world.steps, ['steps']);
});

void test('whoever is not the copy’s owner is offered no «Add» in the switcher', () => {
  const { at, steps } = makeSwitcherWorld();
  const switcher = switcherOf(() => null, { ...at, session: { ways: [], isCopyOwner: false } });
  whoProps(makeSignedInHere({ switcher: switcherOf(() => null, at) })).onAddWorkspace?.();
  assert.deepEqual([steps, 'onAddWorkspace' in whoProps(makeSignedInHere({ switcher }))], [['steps'], false]);
});

void test('#394 AC7: whoever makes workspaces in a copy not their own is offered «Add» in the switcher', () => {
  const { at, steps } = makeSwitcherWorld();
  const session = { ways: [], isCopyOwner: false, canMakeWorkspaces: true } as const;
  switcherOf(() => null, { ...at, session }).onAdd?.();
  assert.deepEqual(steps, ['steps']);
});

void test('AC3: a sign-in that ran out leads to signing in with the account again, where the copy offers it', () => {
  const world = makeSwitcherWorld();
  const [withAccount, byNameOnly] = [
    switcherOf(() => null, { ...world.at, session: { ways: ['name', 'google'] } }),
    switcherOf(() => null, { ...world.at, session: { ways: ['name'] } }),
  ];
  withAccount.onSignIn?.('ws-3');
  assert.deepEqual([world.steps, byNameOnly.onSignIn], [['start google'], null]);
});

void test('#359: while a workspace opens, the switcher says which one, drawn again at once', () => {
  const world = makeSwitcherWorld();
  const switcher = switcherOf(() => [makeWorkspaceRow()], world.at);
  const before = whoProps(makeSignedInHere({ switcher })).switching;
  switcher.onSwitch('ws-2');
  const during = whoProps(makeSignedInHere({ switcher })).switching;
  assert.deepEqual([before, during, world.steps], [null, 'ws-2', ['redraw', 'open ws-2']]);
});

void test('#359: a switch the server refuses stops showing one opening, drawn again, the page kept', async () => {
  const world = makeSwitcherWorld(new Error('Enter first'));
  const switcher = switcherOf(() => null, world.at);
  switcher.onSwitch('ws-2');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([switcher.opening(), world.steps], [null, ['redraw', 'open ws-2', 'redraw']]);
});

void test('#377: a person entered by name is shown with no address, their own row naming them its owner', () => {
  const rows = [makeWorkspaceRow({ email: null, person: 'Ola' })];
  const { account, workspaces } = whoProps(
    makeSignedInHere({ name: 'Ola', email: null, switcher: makeSwitcherHere({ rows }) }),
  );
  assert.deepEqual(
    [account, workspaces],
    [
      { name: 'Ola', email: null, picture: null },
      [{ id: 'ws-1', name: 'Acme', logo: null, email: null, person: 'Ola', role: 'owner', ...ALONE }],
    ],
  );
});

void test('#360: the switcher’s head and the page name the company of the workspace open, as the list says', () => {
  const rows = [makeWorkspaceRow({ current: false }), makeWorkspaceRow({ id: 'ws-2', name: 'Lumen Works' })];
  const props = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) }));
  assert.deepEqual(props.company, { name: 'Lumen Works', logo: null, accent: null });
});

void test('#387 AC6: the menu and the switcher show each workspace’s icon, and none where it has none', () => {
  const rows = [makeWorkspaceRow({ logo: makeIcon() }), makeWorkspaceRow({ id: 'ws-2', current: false })];
  const props = whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) }));
  assert.deepEqual([props.company?.logo, props.workspaces?.map((one) => one.logo)], [makeIcon(), [makeIcon(), null]]);
});

void test('#360: with the list unread, or no workspace open, the page names no company, as before', () => {
  const [unread, noneOpen] = [null, [makeWorkspaceRow({ current: false })]].map((rows) =>
    whoProps(makeSignedInHere({ switcher: makeSwitcherHere({ rows }) })),
  );
  assert.deepEqual([unread?.company, noneOpen?.company], [undefined, undefined]);
});

void test('#361: the side menu and Settings name the person signed in, with their photo', () => {
  const nadia = makeSignedInHere({ name: 'Nadia' });
  const dana = makeSignedInHere({ picture: 'https://photos.acme.example/dana.png' });
  assert.deepEqual(
    [whoProps(nadia).account, whoProps(dana).account],
    [
      { name: 'Nadia', email: nadia.email, picture: null },
      { name: 'Dana Reyes', email: dana.email, picture: 'https://photos.acme.example/dana.png' },
    ],
  );
});
