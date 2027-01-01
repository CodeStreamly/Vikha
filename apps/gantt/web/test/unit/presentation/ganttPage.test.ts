// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * GanttApp's props for each state of the page: the plan, the wired actions, and the settings it reads and reports.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceProblems } from '@vikha/domain';
import type { GanttSettingsShape } from '../../../../design-system/index.d.ts';
import { FEEDBACK } from '../../../src/domain/feedback.ts';
import { appProps, mountPage } from '../../../src/presentation/ganttPage.ts';
import type { PlanHearer } from '../../../src/presentation/keptPlan.ts';
import { makeDrawn, makeHost, makePageDeps, makePropDeps, nameShown, PAGE_VERSION } from '../../drawing.ts';
import { plan, makeShared } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { DOMAIN_RULES } from '../../../src/application/rules.ts';

const kept: unknown[] = [];
/** The page's dependencies, its settings kept in `kept`: one set for every test, so a test can compare the callbacks the page was handed. */
const deps = makePropDeps(kept);

void test('loading: the empty plan, never the sample data', () => {
  const p = appProps('loading', deps, {});
  assert.deepEqual([p.dataState, p.data?.items, p.mirrorAsOf], ['loading', [], null]);
});

void test('ready: the plan, its times, refresh and retry wired', () => {
  const read = plan();
  const p = appProps({ plan: read, strip: '', state: 'ready' }, deps, {});
  assert.deepEqual([p.dataState, p.mirrorAsOf, p.paymentsAsOf], ['ready', read.asOf, read.paymentsAsOf]);
  assert.equal(p.onRefresh, deps.onRefresh);
  assert.equal(p.onRetry, deps.onRefresh);
});

void test('money received is recorded through the host: onPaymentSave and getRate wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.equal(p.onPaymentSave, deps.onPaymentSave);
  assert.equal(p.getRate, deps.getRate);
  assert.equal(p.onCostSave, deps.onCostSave);
});

void test('what is decided about the problems goes through the host: onProblemSave and onMarkSave wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.deepEqual([p.onProblemSave, p.onMarkSave], [deps.onProblemSave, deps.onMarkSave]);
});

void test('#459: what a project is called is saved through the host: onProjectSave wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.equal(p.onProjectSave, deps.onProjectSave);
});

void test('#423: time off is asked for and decided on through the host: onTimeOffSave wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.equal(p.onTimeOffSave, deps.onTimeOffSave);
});

void test('#12: a person’s card is saved through the host: onPersonSave wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.equal(p.onPersonSave, deps.onPersonSave);
});

void test('the viewer’s own name and photo are saved through the host: onProfileSave wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.equal(p.onProfileSave, deps.onProfileSave);
});

void test("the saved settings go in, and a change goes back as its shared part only, without the viewer's dark", async () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, { lang: 'en', theme: 'dark' });
  assert.deepEqual(p.settings, { lang: 'en', theme: 'dark' });
  const all: GanttSettingsShape = {
    lang: 'en',
    theme: 'dark',
    ...makeShared({ hiddenPeople: ['bot'], priorities: { acme: 100 }, people: { 'dev-1': { hours: 120 } } }),
  };
  await p.onSettings?.({ ...all, dark: true });
  const { lang: _l, theme: _t, ...sharedPart } = all;
  assert.deepEqual(kept, [sharedPart]);
  assert.deepEqual(appProps('loading', deps, {}).settings, {});
});

void test("the save's promise goes back to GanttApp, so it says a refusal: a conflict stays a conflict", async () => {
  const conflict = Object.assign(new Error('The settings changed since this page read them'), { conflict: true });
  const p = appProps(
    { plan: plan(), strip: '', state: 'ready' },
    { ...deps, onSettings: () => Promise.reject(conflict) },
    {},
  );
  await assert.rejects(
    Promise.resolve(p.onSettings?.({ lang: 'en', theme: 'light', dark: false, ...makeShared({}) })),
    conflict,
  );
});

void test('a server that cannot be reached: GanttApp keeps the settings itself, nothing goes to the server', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, null);
  assert.equal(p.settings, undefined);
  assert.equal(p.onSettings, undefined);
});

void test("AC7: the error state hands GanttApp the failed read's code; a read that worked, or is loading, none", () => {
  const failed = (code: string | null) => appProps({ plan: null, strip: '', state: 'error', code }, deps, null);
  const ready = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, null);
  assert.deepEqual(
    [failed('req-7f3a').errorCode, failed(null).errorCode, ready.errorCode, appProps('loading', deps, null).errorCode],
    ['req-7f3a', null, null, null],
  );
});

void test('#769: the error state hands GanttApp the kind of the failure from the same read; every other state none', () => {
  const failed = { plan: null, strip: '', state: 'error', code: 'req-8' } as const;
  const ready = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, null);
  const away = appProps({ ...failed, kind: 'database-away' }, deps, null);
  assert.deepEqual(
    [
      away.errorKind,
      appProps(failed, deps, null).errorKind,
      ready.errorKind,
      appProps('loading', deps, null).errorKind,
    ],
    ['database-away', null, null, null],
  );
});

/** The element the page mounts into. */
const PAGE = ['root'];

/** The props GanttApp was given when the page drew its loading state, then a ready plan. */
function drawLoadingThenReady(): ReturnType<typeof makeDrawn> {
  const drawn = makeDrawn();
  const draw = mountPage(makePageDeps(makeHost(PAGE, drawn)));
  draw('loading', {});
  draw({ plan: plan(), strip: '', state: 'ready' }, null);
  return drawn;
}

void test('every drawn state shows where to support the author', () => {
  const drawn = drawLoadingThenReady();
  assert.deepEqual(
    drawn.props.map((p) => p.support),
    [
      { coin: 'USDT', network: 'TRC20', address: 'TEU49Mb6DJFEyn7gmUHg25k1zEJonwyQV3' },
      { coin: 'USDT', network: 'TRC20', address: 'TEU49Mb6DJFEyn7gmUHg25k1zEJonwyQV3' },
    ],
  );
});

void test('AC1: every drawn state offers help and feedback, the one record with only where problems go added', () => {
  const drawn = makeDrawn();
  const choices: WorkspaceProblems[] = [{ to: 'off' }, { to: 'link', link: 'https://forms.lumen.example' }];
  const problems = (): WorkspaceProblems => choices.shift() ?? { to: 'github' };
  const draw = mountPage({ ...makePageDeps(makeHost(PAGE, drawn)), problems });
  draw('loading', {});
  draw({ plan: null, strip: '', state: 'error', code: 'req-7f3a' }, null);
  assert.deepEqual(
    drawn.props.map((p) => p.feedback),
    [
      { ...FEEDBACK, problems: { to: 'off' } },
      { ...FEEDBACK, problems: { to: 'link', link: 'https://forms.lumen.example' } },
    ],
  );
});

void test('a draw carries the members the host has at that draw', () => {
  const drawn = makeDrawn();
  const states = [null, [{ person: 'dev-1', role: 'finance' as const, state: 'active' as const }]];
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    team: () => ({ members: states.shift() ?? null, onMemberSave: () => Promise.reject(new Error('unused')) }),
  });
  draw({ plan: plan(), strip: '', state: 'ready' }, null);
  draw({ plan: plan(), strip: '', state: 'ready' }, null);
  assert.deepEqual(
    drawn.props.map((p) => p.data?.members),
    [undefined, [{ person: 'dev-1', role: 'finance', state: 'active' }]],
  );
});

void test('a redraw of the same opened plan hands GanttApp the plan it has, so nothing refreshed or saved is dropped', () => {
  const drawn = makeDrawn();
  const members = () => [{ person: 'dev-1', role: 'finance' as const, state: 'active' as const }];
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    team: () => ({ members: members(), onMemberSave: () => Promise.reject(new Error('unused')) }),
  });
  const opened = { plan: plan(), strip: '', state: 'ready' } as const;
  draw('loading', {});
  draw(opened, null);
  draw(opened, null);
  draw({ ...opened }, null);
  const [loading, first, again, reopened] = drawn.props.map((p) => p.data);
  assert.deepEqual([loading === first, first === again, again === reopened], [false, true, false]);
  assert.deepEqual([first?.items.length, first?.members], [plan().items.length, members()]);
});

void test('a refreshed plan carries the members the host has then, as the opened one does', async () => {
  const [drawn, fresh] = [makeDrawn(), prepare(plan())];
  const members = [{ person: 'dev-1', role: 'finance' as const, state: 'active' as const }];
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    onRefresh: () => Promise.resolve({ data: fresh }),
    team: () => ({ members, onMemberSave: () => Promise.reject(new Error('unused')) }),
  });
  draw('loading', {});
  assert.deepEqual(await drawn.props[0]?.onRefresh?.(), { data: { ...fresh, members } });
});

void test('#378: a plan opened with no tracker is drawn again as connected once a refresh brings one, its plan kept', async () => {
  const drawn = makeDrawn();
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    onRefresh: () => Promise.resolve({ data: prepare(plan()) }),
  });
  draw({ plan: plan([]), strip: '', state: 'empty', connected: false }, null);
  await drawn.props[0]?.onRefresh?.();
  const [opened, again] = drawn.props;
  assert.deepEqual(
    [drawn.props.map((p) => p.trackerConnected), opened?.data === again?.data, again?.dataState],
    [[false, true], true, 'empty'],
  );
});

void test('every drawn state carries Connections and the workspace’s settings as the host has them at that draw', () => {
  const drawn = makeDrawn();
  const states = [{}, { mcp: { url: 'https://vikha.acme.example/mcp', clients: [] } }];
  const onWorkspaceDelete = (): Promise<{ ok: true }> => Promise.resolve({ ok: true });
  const setups = [{}, { workspaceSetup: setupOf(makeWorkspaceView(), null), onWorkspaceDelete }];
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    connections: () => states.shift() ?? {},
    workspace: () => setups.shift() ?? {},
  });
  draw('loading', {});
  draw('loading', {});
  assert.deepEqual(
    drawn.props.map((p) => [p.mcp, nameShown(p), p.onWorkspaceDelete]),
    [
      [undefined, undefined, undefined],
      [{ url: 'https://vikha.acme.example/mcp', clients: [] }, 'Acme', onWorkspaceDelete],
    ],
  );
});

void test('every draw hands GanttApp the shared domain’s rules, one object from draw to draw', () => {
  const drawn = drawLoadingThenReady();
  const [first, second] = drawn.props.map((p) => p.rules);
  assert.deepEqual(
    [Object.keys(first ?? {}), first === second],
    [['expectedDue', 'weeklyLoad', 'evm', 'criticalPath', 'isOverdue', 'checks'], true],
  );
  assert.equal(first, DOMAIN_RULES);
});

void test('a page without #root is refused before anything is drawn', () => {
  const drawn = makeDrawn();
  assert.throws(() => mountPage(makePageDeps(makeHost([], drawn))), /The page has no #root/u);
  assert.deepEqual(drawn, makeDrawn());
});

void test('GanttApp is mounted once into #root and drawn again with each state, the version beside the plan', async () => {
  const drawn = makeDrawn();
  const heard: unknown[] = [];
  const draw = mountPage(makePageDeps(makeHost(PAGE, drawn), heard));
  draw('loading', {});
  draw({ plan: plan(), strip: '', state: 'ready' }, null);
  assert.deepEqual(drawn.roots, [{ id: 'root' }]);
  assert.deepEqual(
    drawn.props.map((p) => [p.dataState, p.version === PAGE_VERSION.version]),
    [
      ['loading', true],
      ['ready', true],
    ],
  );
  await drawn.props[0]?.onSettings?.({
    lang: 'en',
    theme: 'dark',
    dark: true,
    ...makeShared({ hiddenPeople: ['bot'] }),
  });
  assert.deepEqual(heard, [makeShared({ hiddenPeople: ['bot'] })]);
});

void test('each that hears of plans hears of the plan drawn and of the one refreshed to', async () => {
  const [drawn, heard]: [ReturnType<typeof makeDrawn>, unknown[]] = [makeDrawn(), []];
  const refreshed = { data: prepare(plan()) };
  const hearer: PlanHearer = {
    show: (opened) => heard.push(opened),
    refreshed: async (pulling) => {
      heard.push(await pulling);
      return pulling;
    },
  };
  const page = { ...makePageDeps(makeHost(['root'], drawn)), onRefresh: () => Promise.resolve(refreshed) };
  const opened = { plan: plan(), strip: '', state: 'ready' } as const;
  mountPage({ ...page, hearing: [hearer, hearer] })(opened, null);
  await drawn.props[0]?.onRefresh?.();
  assert.deepEqual([heard[0] === opened, heard[2] === refreshed], [true, true]);
  assert.deepEqual(heard, [opened, opened, refreshed, refreshed]);
});
