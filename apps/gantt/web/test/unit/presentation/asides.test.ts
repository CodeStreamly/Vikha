// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pages opened in place of the copy (#388): each drawn over the workspaces of a person who is in, as read, and the
 * list over the invitations that wait for somebody in none, or the steps of their first workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JoinPageProps, SignInProps, WorkspaceStepsProps } from '../../../../design-system/index.d.ts';
import type { OwnSession, WaitingSession } from '../../../src/application/session.ts';
import type { WaitingInvitation } from '../../../src/application/waitingInvitations.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { asidesOf } from '../../../src/presentation/asides.ts';
import { makeEmail, reporter } from '../../fixtures.ts';
import { fakeWaiting, makeWaitingInvitation } from '../../inviting.ts';
import { keptProps, makeAddress, makeSeen, mountedWith } from '../../mounting.ts';
import { fakeWorkspaceSource, makeSignedInPerson, makeTwoWorkspaceRows } from '../../signingIn.ts';

/**
 * The asides of Dana's page, the server listing these workspaces and invitations; what each drew, the steps, the
 * reports.
 */
function makeAsides(listed: WorkspaceRow[] | Error, waiting: WaitingInvitation[] = [], search = '') {
  const [{ source, steps }, heard] = [fakeWorkspaceSource(listed), reporter()];
  const [made, joined, picked] = [[] as WorkspaceStepsProps[], [] as JoinPageProps[], [] as SignInProps[]];
  const drawn = {
    WorkspaceSteps: keptProps('WorkspaceSteps', made),
    JoinPage: keptProps('JoinPage', joined),
    SignIn: keptProps('SignIn', picked),
  };
  const address = makeAddress(steps, { pathname: '/', search });
  const window = {
    ...mountedWith(makeSeen<object>(), drawn),
    ...address,
    location: { ...address.location, host: 'vikha.local' },
  };
  const store = { keep: () => Promise.resolve() };
  const { source: invited } = fakeWaiting({ list: waiting }, steps);
  const deps = { workspaces: { source, reporter: heard }, invited, store, enter: () => Promise.resolve(null) };
  return { asides: asidesOf(window, deps), made, joined, picked, steps, reports: heard.reports };
}

void test('AC5: the steps of making a workspace end its address as the copy ends those there are', async () => {
  const rows = makeTwoWorkspaceRows().map((row) => ({ ...row, url: 'https://acme.vikha.example' }));
  const { asides, made } = makeAsides(rows);
  await asides.make(makeSignedInPerson());
  assert.deepEqual(
    made.map(({ ending }) => ending),
    ['.vikha.example'],
  );
});

void test('#393: the first visit names the workspace that is open', async () => {
  const { asides, joined } = makeAsides(makeTwoWorkspaceRows());
  await asides.join(makeSignedInPerson());
  assert.deepEqual(
    joined.map(({ workspace }) => workspace.name),
    ['Acme'],
  );
});

void test('AC1: the list opened by its address shows the workspaces as the server lists them', async () => {
  const { asides, picked } = makeAsides(makeTwoWorkspaceRows());
  await asides.pick({ person: makeSignedInPerson(), ways: ['google'], names: [] });
  assert.deepEqual(
    picked.map(({ workspaces }) => workspaces?.map(({ name }) => name)),
    [['Acme', 'Lumen Works']],
  );
});

void test('a list the server does not give is reported, and the start says what is wrong', async () => {
  const { asides, picked, steps, reports } = makeAsides(new Error('HTTP 502'));
  await asides.pick({ person: makeSignedInPerson(), ways: ['google'], names: [] });
  assert.deepEqual([picked, steps, reports], [[], ['go /'], [['HTTP 502', { action: 'read the workspaces' }]]]);
});

/** Acme and Lumen Works, neither open. */
function makeUnopened(): WorkspaceRow[] {
  return makeTwoWorkspaceRows().map((row) => ({ ...row, current: false }));
}

/** Dana's session where an account signs in. */
function makeDanas(): OwnSession {
  return { person: makeSignedInPerson(), ways: ['google'], names: [] };
}

void test('AC1: the start shows the list over the workspaces it has read, without asking for them again', async () => {
  const { asides, picked, reports } = makeAsides(new Error('HTTP 502'));
  const isShown = await asides.choose(makeDanas(), makeUnopened());
  assert.deepEqual([isShown, picked[0]?.workspaces?.length, reports], [true, 2, []]);
});

void test('AC3: the start shows the list to a person with one workspace whom an invitation waits for', async () => {
  const { asides, picked } = makeAsides([], [makeWaitingInvitation()]);
  const isShown = await asides.choose(makeDanas(), makeUnopened().slice(0, 1));
  assert.deepEqual(
    [isShown, picked.map(({ workspaces, invitations }) => [workspaces?.length, invitations?.length])],
    [true, [[1, 1]]],
  );
});

void test('AC3: the list opened by its address shows the invitations that wait beside the workspaces', async () => {
  const { asides, picked } = makeAsides(makeUnopened(), [makeWaitingInvitation()]);
  await asides.pick(makeDanas());
  assert.deepEqual(
    picked.map(({ workspaces, invitations }) => [workspaces?.length, invitations?.length]),
    [[2, 1]],
  );
});

void test('AC3: a page opened into a workspace asks for no invitation and shows no list', async () => {
  const { asides, picked, steps } = makeAsides([], [makeWaitingInvitation()]);
  const shown = [await asides.choose(makeDanas(), makeTwoWorkspaceRows()), await asides.choose(makeDanas(), null)];
  assert.deepEqual([shown, picked, steps], [[false, false], [], []]);
});

void test('AC3: one workspace, not open, with no invitation shows no list', async () => {
  const { asides, picked, steps } = makeAsides([]);
  const isShown = await asides.choose(makeDanas(), makeUnopened().slice(0, 1));
  assert.deepEqual([isShown, picked, steps], [false, [], ['read invitations']]);
});

void test('AC3: a copy where nobody signs in with an account is asked for no invitation', async () => {
  const { asides, picked, steps } = makeAsides(makeTwoWorkspaceRows(), [makeWaitingInvitation()]);
  await asides.pick({ ...makeDanas(), ways: ['name'] });
  assert.deepEqual([picked.map(({ invitations }) => invitations), steps], [[[]], []]);
});

void test('whoever is not the copy’s owner is offered no workspace to make in the list, wherever shown', async () => {
  const [owner, other] = [makeAsides(makeUnopened()), makeAsides(makeUnopened())];
  await owner.asides.pick(makeDanas());
  await owner.asides.choose(makeDanas(), makeUnopened());
  await other.asides.pick({ ...makeDanas(), isCopyOwner: false });
  await other.asides.choose({ ...makeDanas(), isCopyOwner: false }, makeUnopened());
  assert.deepEqual(
    [owner, other].map(({ picked }) => picked.map((props) => 'onNew' in props)),
    [
      [true, true],
      [false, false],
    ],
  );
});

void test('AC3: an account in no workspace is shown its invitations, its workspaces never asked for', async () => {
  const { asides, picked, reports } = makeAsides(new Error('HTTP 401'), [makeWaitingInvitation()]);
  const waiting = { name: 'Omar', email: makeEmail('omar'), canAdd: false };
  await asides.wait({ person: null, ways: ['google'], names: [], waiting });
  assert.deepEqual(
    [picked.map(({ workspaces, invitations, account }) => [workspaces, invitations?.length, account]), reports],
    [[[[], 1, { name: 'Omar', email: makeEmail('omar') }]], []],
  );
});

/** Ola's session, a name in no workspace of a copy on its own machine; `over` changes some of it. */
function makeInNone(over: Partial<WaitingSession> = {}): WaitingSession {
  const waiting = { name: 'Ola', email: null, canAdd: true };
  return { person: null, ways: ['google', 'name'], names: ['Ola'], waiting, ...over };
}

void test('#386 AC1, AC3: a name in no workspace is shown the steps at once, and is not asked for its name again', async () => {
  const { asides, made, picked } = makeAsides(new Error('HTTP 401'));
  await asides.wait(makeInNone());
  assert.deepEqual(
    [made.map(({ steps, person, ending }) => [steps, person, ending]), picked],
    [[[['company', 'start'], { name: 'Ola', picture: null }, '.vikha.local']], []],
  );
});

void test('#386 AC1: an account in none is asked how it is seen too', async () => {
  const { asides, made } = makeAsides([]);
  await asides.wait(makeInNone({ waiting: { name: 'Omar', email: makeEmail('omar'), canAdd: true } }));
  assert.deepEqual(
    made.map(({ steps }) => steps),
    [['company', 'you', 'start']],
  );
});

void test('#386 AC4: leaving the steps leads to the start page, which shows the list and not the steps again', async () => {
  const [first, left] = [makeAsides([]), makeAsides([], [], '?pick=workspace')];
  await first.asides.wait(makeInNone());
  first.made[0]?.onCancel?.();
  await left.asides.wait(makeInNone());
  assert.deepEqual(
    [first.steps.at(-1), left.made, left.picked.map((props) => 'onNew' in props)],
    ['go /?pick=workspace', [], [true]],
  );
});

void test('#386 AC1: a copy that holds no workspace shows the steps at once, and leaving them leads to the list there too', async () => {
  const empty = makeInNone({ isEmpty: true });
  const [start, list, again] = ['', '?pick=workspace', '?new=workspace'].map((search) => makeAsides([], [], search));
  await start?.asides.wait(empty);
  start?.made[0]?.onCancel?.();
  await list?.asides.wait(empty);
  await again?.asides.wait(empty);
  assert.deepEqual(
    [start, list, again].map((page) => [page?.made.length, page?.picked.map((props) => 'onNew' in props)]),
    [
      [1, []],
      [0, [true]],
      [1, []],
    ],
  );
  assert.equal(start?.steps.at(-1), 'go /?pick=workspace');
});

void test('#386 AC1: with an invitation waiting the list comes first, and its own workspace opens the steps', async () => {
  const [start, asked] = [
    makeAsides([], [makeWaitingInvitation()]),
    makeAsides([], [makeWaitingInvitation()], '?new=workspace'),
  ];
  await start.asides.wait(makeInNone());
  await asked.asides.wait(makeInNone());
  assert.deepEqual(
    [start, asked].map(({ made, picked }) => [made.length, picked.length]),
    [
      [0, 1],
      [1, 0],
    ],
  );
});

void test('#386 AC1: whoever may make no workspace gets the list, at the steps’ address too', async () => {
  const { asides, made, picked } = makeAsides([], [], '?new=workspace');
  await asides.wait(makeInNone({ waiting: { name: 'Omar', email: makeEmail('omar'), canAdd: false } }));
  assert.deepEqual([made, picked.map((props) => 'onNew' in props)], [[], [false]]);
});
