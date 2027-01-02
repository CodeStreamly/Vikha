// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The whole page following a change: what GanttApp is handed when someone else saved, and while nobody did.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rereading, type PageState } from '../../../src/application/rereading.ts';
import { ProblemsKeeper } from '../../../src/application/problems.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { WorkspaceSetupKeeper } from '../../../src/application/workspaceSetup.ts';
import { EnteredWorkspaces } from '../../../src/application/enteredWorkspaces.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { openGoogleSignIn } from '../../../src/presentation/googleSignIn.ts';
import { openTeam } from '../../../src/presentation/members.ts';
import { MembersKeeper } from '../../../src/application/members.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { FakeCopySignIn, makeInUse, makeSaved } from '../../copySignIn.ts';
import { makeDrawn, makeHost, makePageDeps, nameShown } from '../../drawing.ts';
import { makePayment, makeShared, plan, reporter, source } from '../../fixtures.ts';
import { asTold } from '../../inviting.ts';
import { makeSettingsServer } from '../../settingsServer.ts';
import { fakeProblems, makeWorkspaceView } from '../../settingUp.ts';
import { fakeWorkspaceSource } from '../../signingIn.ts';

const unused = (): Promise<never> => Promise.reject(new Error('unused'));

/** A page drawn with no payment, whose server now has one, other settings, the workspace renamed, problems going nowhere. */
async function makeFollowing() {
  const [drawn, server, names] = [makeDrawn(), makeSettingsServer(), ['Acme', 'Acme Studio']];
  const settings = new SettingsKeeper(server.store);
  const views = {
    read: () => Promise.resolve(makeWorkspaceView({ name: names.shift() ?? 'Acme Studio' })),
    save: unused,
    seenBy: unused,
    clearExample: unused,
  };
  const setup = new WorkspaceSetupKeeper(views, { settings, reporter: reporter() });
  const team = openTeam(new MembersKeeper({ list: unused, save: unused }, asTold), reporter(), false);
  const started: PageState = [{ plan: plan(), strip: '', state: 'ready' }, await settings.read()];
  const problems = new ProblemsKeeper(fakeProblems({ to: 'github' }, { to: 'off' }, { to: 'github' }));
  const signIns = new FakeCopySignIn(makeSaved());
  const copySignIn = openGoogleSignIn(signIns, { reporter: reporter(), go: () => undefined, redraw: () => undefined });
  await Promise.all([setup.read(), problems.open(reporter()), copySignIn.opened]);
  const draw = mountPage({
    ...makePageDeps(makeHost(['root'], drawn)),
    team: team.state,
    problems: () => problems.shown(),
    copySignIn: copySignIn.props,
    workspace: () => workspaceSetupProps(setup.shown(), unused),
  });
  draw(...started);
  const paid = { ...plan(), payments: [makePayment()] };
  const workspaces = new EnteredWorkspaces(fakeWorkspaceSource().source, null);
  const tasks = { settled: () => Promise.resolve(() => false) };
  const shown = { tasks, settings, team, setup, copySignIn, problems, workspaces };
  const parts = { plan: source(new Error('unused'), paid), ...shown, draw };
  return { drawn, draw, started, server, signIns, plans: parts.plan, ...rereading(parts, started) };
}

void test('AC1: a payment, a setting and the workspace’s name someone saved reach GanttApp in one draw', async () => {
  const { drawn, server, read } = await makeFollowing();
  server.change(makeShared({ blockedLimit: 8 }));
  (await read()).take();
  assert.deepEqual(
    drawn.props.map((p) => [p.data?.payments?.length, p.settings?.blockedLimit, nameShown(p)]),
    [
      [undefined, 3, 'Acme'],
      [1, 8, 'Acme Studio'],
    ],
  );
});

void test('#430 AC4: the copy’s sign-in as it stands since someone else tested it reaches GanttApp with the rest', async () => {
  const { drawn, signIns, read } = await makeFollowing();
  signIns.kept = makeInUse();
  (await read()).take();
  assert.deepEqual(
    drawn.props.map((p) => p.googleSignIn?.state),
    ['saved', 'on'],
  );
});

void test('AC6: where problems go, changed by the owner and changed back, reaches the open page of a member each time', async () => {
  const { drawn, read } = await makeFollowing();
  (await read()).take();
  (await read()).take();
  assert.deepEqual(
    drawn.props.map((p) => p.feedback?.problems),
    [{ to: 'github' }, { to: 'off' }, { to: 'github' }],
  );
});

void test('AC6: GanttApp is mounted once and handed its own settings object, so its route, filters and zoom stay', async () => {
  const { drawn, read } = await makeFollowing();
  (await read()).take();
  const [before, after] = drawn.props;
  assert.deepEqual(
    [drawn.roots.length, drawn.props.length, before?.settings === after?.settings, after?.dataState],
    [1, 2, true, 'ready'],
  );
});

void test('AC6: what was read and is not taken up leaves GanttApp the plan it has, a redraw for another reason too', async () => {
  const { drawn, draw, started, read } = await makeFollowing();
  await read();
  draw(...started);
  const [before, after] = drawn.props;
  assert.deepEqual([before?.data === after?.data, before?.workspaceSetup === after?.workspaceSetup], [true, true]);
});

void test('the moment a beat tells reaches GanttApp in a plan of its own, which is how it takes one, with nothing read', async () => {
  const { drawn, plans, showReadAt } = await makeFollowing();
  await showReadAt('2026-12-04T09:10');
  const [before, after] = drawn.props;
  assert.deepEqual(
    [after?.data, after?.mirrorAsOf],
    [{ ...before?.data, asOf: '2026-12-04T09:10' }, '2026-12-04T09:10'],
  );
  assert.deepEqual(
    [before?.data === after?.data, before?.settings === after?.settings, plans.calls],
    [false, true, []],
  );
});
