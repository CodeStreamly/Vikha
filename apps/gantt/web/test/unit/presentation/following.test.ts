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
import { openTeam } from '../../../src/presentation/members.ts';
import { MembersKeeper } from '../../../src/application/members.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { makeDrawn, makeHost, makePageDeps } from '../../drawing.ts';
import { makePayment, makeShared, plan, reporter, source } from '../../fixtures.ts';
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
  const team = openTeam(new MembersKeeper({ list: unused, save: unused }), reporter(), false);
  const started: PageState = [{ plan: plan(), strip: '', state: 'ready' }, await settings.read()];
  const problems = new ProblemsKeeper(fakeProblems({ to: 'github' }, { to: 'off' }, { to: 'github' }));
  await Promise.all([setup.read(), problems.open(reporter())]);
  const draw = mountPage({
    ...makePageDeps(makeHost(['root'], drawn)),
    team: team.state,
    problems: () => problems.shown(),
    workspace: () => workspaceSetupProps(setup.shown(), unused),
  });
  draw(...started);
  const paid = { ...plan(), payments: [makePayment()] };
  const workspaces = new EnteredWorkspaces(fakeWorkspaceSource().source, null);
  const parts = { plan: source(new Error('unused'), paid), settings, team, setup, problems, workspaces, draw };
  return { drawn, draw, started, server, read: rereading(parts, started) };
}

void test('AC1: a payment, a setting and the workspace’s name someone saved reach GanttApp in one draw', async () => {
  const { drawn, server, read } = await makeFollowing();
  server.change(makeShared({ blockedLimit: 8 }));
  (await read()).take();
  assert.deepEqual(
    drawn.props.map((p) => [p.data?.payments?.length, p.settings?.blockedLimit, p.workspaceSetup?.name]),
    [
      [undefined, 3, 'Acme'],
      [1, 8, 'Acme Studio'],
    ],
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
