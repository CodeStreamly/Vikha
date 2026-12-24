// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The pages opened in place of the copy by a person who is in (#388): each drawn over their workspaces as read. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JoinPageProps, SignInProps, WorkspaceStepsProps } from '../../../../design-system/index.d.ts';
import type { WorkspaceRow } from '../../../src/application/workspaces.ts';
import { asidesOf } from '../../../src/presentation/asides.ts';
import { reporter } from '../../fixtures.ts';
import { keptProps, makeAddress, makeSeen, mountedWith } from '../../mounting.ts';
import { fakeWorkspaceSource, makeSignedInPerson, makeTwoWorkspaceRows } from '../../signingIn.ts';

/** The asides of Dana's page, the server listing these workspaces; what each drew, where the page went, the reports. */
function makeAsides(listed: WorkspaceRow[] | Error) {
  const [{ source, steps }, heard] = [fakeWorkspaceSource(listed), reporter()];
  const [made, joined, picked] = [[] as WorkspaceStepsProps[], [] as JoinPageProps[], [] as SignInProps[]];
  const drawn = {
    WorkspaceSteps: keptProps('WorkspaceSteps', made),
    JoinPage: keptProps('JoinPage', joined),
    SignIn: keptProps('SignIn', picked),
  };
  const address = makeAddress(steps, { pathname: '/', search: '' });
  const window = {
    ...mountedWith(makeSeen<object>(), drawn),
    ...address,
    location: { ...address.location, host: 'vikha.local' },
  };
  const store = { keep: () => Promise.resolve() };
  const deps = { workspaces: { source, reporter: heard }, store, enter: () => Promise.resolve(null) };
  return { asides: asidesOf(window, deps), made, joined, picked, steps, reports: heard.reports };
}

void test('AC5: the steps of making a workspace end its address as the copy gives them to those there are', async () => {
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

void test('AC1: the start shows the list over the workspaces it has read already, without asking again', async () => {
  const { asides, picked, reports } = makeAsides(new Error('HTTP 502'));
  await asides.choose({ person: makeSignedInPerson(), ways: ['google'], names: [] }, makeTwoWorkspaceRows());
  assert.deepEqual([picked[0]?.workspaces?.length, reports], [2, []]);
});
