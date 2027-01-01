// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a tracker is connected, as GanttApp is told it (#378): as the plan opened, as each refresh said since, and
 * once the workspace's settings hold an account; the page drawn again when that changes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GanttAppProps, GanttLoadResult, WorkspaceSetup } from '../../../../design-system/index.d.ts';
import type { Opened } from '../../../src/application/loadPlan.ts';
import { NotConnectedError } from '../../../src/application/ports.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { watchingTracker } from '../../../src/presentation/tracker.ts';
import type { SetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { plan } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';

/** An empty plan opened with no tracker connected. */
const NONE: Opened = { plan: plan([]), strip: '', state: 'empty', connected: false };

/** An empty plan opened from a tracker with nothing in it. */
const FOUND: Opened = { plan: plan([]), strip: '', state: 'empty' };

/** The watch, and how many times it drew the page again. */
function makeWatch() {
  const drawn = { times: 0 };
  const watch = watchingTracker();
  const props = (opened: Opened | 'loading', setup: SetupProps = {}) =>
    watch.props(opened, setup, () => {
      drawn.times += 1;
    });
  return { refreshing: watch.refreshing, props, drawn };
}

/** The settings with this tracker account over a whole one. */
function makeSetup(account: Partial<WorkspaceSetup['jira']> = {}): WorkspaceSetup {
  const whole = { site: 'https://acme.example', email: 'pat@acme.example', projects: ['DEMO'], tokenSet: true };
  return { ...setupOf(makeWorkspaceView(), null), jira: { ...whole, ...account } };
}

/** What a refresh answering so comes to: the plan, or the reason it was refused. */
async function refreshed(
  { refreshing }: ReturnType<typeof makeWatch>,
  answer: () => Promise<GanttLoadResult>,
): Promise<GanttLoadResult | string> {
  return refreshing(answer)().catch((error: unknown) => String(error));
}

void test('AC1: an empty plan opened with no tracker says so; one still loading, or pulled from a tracker, says one is connected', () => {
  const { props } = makeWatch();
  assert.deepEqual(
    [NONE, FOUND, 'loading' as const].map((opened) => props(opened)),
    [{ trackerConnected: false }, { trackerConnected: true }, { trackerConnected: true }],
  );
});

void test('a refresh that brings a plan says a tracker is connected, drawn again once, the plan handed on', async () => {
  const made = makeWatch();
  made.props(NONE);
  const read = { data: prepare(plan()) };
  const answers = [
    await refreshed(made, () => Promise.resolve(read)),
    await refreshed(made, () => Promise.resolve(read)),
  ];
  assert.deepEqual([answers, made.drawn.times, made.props(NONE).trackerConnected], [[read, read], 1, true]);
});

void test('a refresh that finds no tracker says so; one that only failed changes nothing; both are refused on', async () => {
  const made = makeWatch();
  made.props(NONE);
  const failed = await refreshed(made, () => Promise.reject(new Error('Jira down')));
  const afterFailure = [made.drawn.times, made.props(FOUND).trackerConnected];
  const none = await refreshed(made, () => Promise.reject(new NotConnectedError('No tracker account')));
  assert.deepEqual(
    [failed, afterFailure, none, made.drawn.times, made.props(FOUND).trackerConnected],
    ['Error: Jira down', [0, true], 'NotConnectedError: No tracker account', 1, false],
  );
});

void test('a refresh that brings the kept plan with no tracker connected hands it on and says none is', async () => {
  const made = makeWatch();
  made.props(FOUND);
  const read = { data: prepare(plan()), notConnected: true as const };
  const answer = await refreshed(made, () => Promise.resolve(read));
  assert.deepEqual([answer, made.drawn.times, made.props(FOUND).trackerConnected], [read, 1, false]);
});

void test('AC4: an account in the settings is a tracker connected before any refresh, its projects chosen or not; a part of one is not', () => {
  const { props } = makeWatch();
  const accounts = [{}, { site: '' }, { email: '' }, { projects: [] }, { tokenSet: false }];
  assert.deepEqual(
    accounts.map((account) => props(NONE, { workspaceSetup: makeSetup(account) }).trackerConnected),
    [true, false, false, true, false],
  );
});

void test('a save of the settings draws the page again once kept, and hands the saved ones on; a refused one does not', async () => {
  const { props, drawn } = makeWatch();
  const [saved, change] = [
    makeSetup(),
    { action: 'workspace.edit' as const, by: 'dev-1', comment: 'Connected', summary: 'Tracker' },
  ];
  const saveOver = (onWorkspaceSave: NonNullable<GanttAppProps['onWorkspaceSave']>) =>
    props(NONE, { workspaceSetup: saved, onWorkspaceSave }).onWorkspaceSave;
  const kept = await saveOver(() => Promise.resolve(saved))?.(saved, change);
  const afterSave = drawn.times;
  await assert.rejects(
    async () => saveOver(() => Promise.reject(new Error('Not allowed')))?.(saved, change),
    /Not allowed/u,
  );
  assert.deepEqual([kept, afterSave, drawn.times], [saved, 1, 1]);
});
