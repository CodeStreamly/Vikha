// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's parts read again: all shown in one draw, the tracker never pulled, the settings another object only when
 * they changed, and a workspace switched in another tab seen.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rereading, type PageState } from '../../../src/application/rereading.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { EnteredWorkspaces } from '../../../src/application/enteredWorkspaces.ts';
import { makeShared, plan, source } from '../../fixtures.ts';
import { makeSettingsServer } from '../../settingsServer.ts';
import { fakeWorkspaceSource, makeTwoWorkspaceRows, makeWorkspaceRow } from '../../signingIn.ts';

/** A page open on Acme with two tasks, read again from a server whose plan has a third and whose workspaces are `rows`. */
async function makeOpenPage(rows = [makeWorkspaceRow({ name: 'Acme Studio' })]) {
  const [server, steps, drawn]: [ReturnType<typeof makeSettingsServer>, string[], PageState[]] = [
    makeSettingsServer(),
    [],
    [],
  ];
  const settings = new SettingsKeeper(server.store);
  const plans = source(new Error('unused'), plan(['DEMO-1', 'DEMO-2', 'DEMO-3']));
  const started: PageState = [{ plan: plan(), strip: '', state: 'ready' }, await settings.read()];
  const part = (name: string) => ({ again: () => Promise.resolve(() => void steps.push(name)) });
  const workspaces = new EnteredWorkspaces(fakeWorkspaceSource(rows).source, [makeWorkspaceRow()]);
  const draw = (...state: PageState): void => {
    steps.push('draw');
    drawn.push(state);
  };
  const parts = {
    plan: plans,
    settings,
    team: part('team'),
    setup: part('setup'),
    copySignIn: part('copySignIn'),
    problems: part('problems'),
    workspaces,
    draw,
  };
  return { server, settings, plans, started, steps, drawn, workspaces, read: rereading(parts, started) };
}

void test('AC1: every part is shown in one draw, the last built plan asked for and the tracker never pulled', async () => {
  const page = await makeOpenPage();
  const again = await page.read();
  const before = [...page.steps];
  const isShown = again.take();
  assert.deepEqual(
    [before, isShown, page.steps, page.plans.calls],
    [[], true, ['team', 'setup', 'copySignIn', 'problems', 'draw'], ['last']],
  );
  assert.deepEqual(
    [page.drawn[0]?.[0].plan?.items.length, page.workspaces.rows()?.[0]?.name, again.isElsewhere],
    [3, 'Acme Studio', false],
  );
});

void test('settings nobody changed are handed on as the object they were; changed ones as they are now', async () => {
  const page = await makeOpenPage();
  (await page.read()).take();
  page.server.change(makeShared({ blockedLimit: 8 }));
  (await page.read()).take();
  (await page.read()).take();
  const [same, changed, kept] = page.drawn.map(([, settings]) => settings);
  assert.deepEqual(
    [same === page.started[1], changed, kept === changed],
    [true, makeShared({ blockedLimit: 8 }), true],
  );
});

void test('settings the person changed since the read leave everything read unshown', async () => {
  const page = await makeOpenPage();
  const again = await page.read();
  await page.settings.keep(makeShared({ blockedLimit: 9 }));
  assert.deepEqual([again.take(), page.steps], [false, []]);
});

void test('another workspace open at the server is seen before anything is shown', async () => {
  const [acme, lumen] = makeTwoWorkspaceRows().map((row) => ({ ...row, current: !row.current }));
  const page = await makeOpenPage([acme, lumen].flatMap((row) => row ?? []));
  assert.deepEqual([(await page.read()).isElsewhere, page.steps], [true, []]);
});
