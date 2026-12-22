// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * GanttApp's props for each state of the page: the plan, the wired actions, and the settings it reads and reports.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReactElement } from 'react';
import type { GanttAppProps, GanttSettingsShape } from '../../../../design-system/index.d.ts';
import { FEEDBACK } from '../../../src/domain/feedback.ts';
import { appProps, mountPage } from '../../../src/presentation/ganttPage.ts';
import type { Host, PropDeps } from '../../../src/presentation/ganttPage.ts';
import { versionProps } from '../../../src/presentation/versionProps.ts';
import { plan, makeShared } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';
import { setupOf } from '../../../src/application/setupParts.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { DOMAIN_RULES } from '../../../src/application/rules.ts';

const unused = () => Promise.reject(new Error('unused'));
const kept: unknown[] = [];
/** The page's dependencies on 3 Dec 2026: settings kept in `kept`, every call to the server refused. */
function makeDeps(): PropDeps {
  return {
    today: '2026-12-03',
    onRefresh: unused,
    onSettings: (s) => {
      kept.push(s);
      return Promise.resolve();
    },
    onPaymentSave: unused,
    onCostSave: unused,
    getRate: unused,
    share: ({ lang: _lang, theme: _theme, ...shared }) => shared,
  };
}

/** Those dependencies, one set for every test, so a test can compare the callbacks the page was handed. */
const deps = makeDeps();

void test('loading: the empty plan, never the sample data', () => {
  const p = appProps('loading', deps, {});
  assert.deepEqual([p.dataState, p.data?.items, p.mirrorAsOf], ['loading', [], null]);
});

void test('ready: the plan, its times, refresh and retry wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.deepEqual([p.dataState, p.mirrorAsOf, p.paymentsAsOf], ['ready', '2026-12-03T19:40', '2026-12-03T19:41']);
  assert.equal(p.onRefresh, deps.onRefresh);
  assert.equal(p.onRetry, deps.onRefresh);
});

void test('money received is recorded through the host: onPaymentSave and getRate wired', () => {
  const p = appProps({ plan: plan(), strip: '', state: 'ready' }, deps, {});
  assert.equal(p.onPaymentSave, deps.onPaymentSave);
  assert.equal(p.getRate, deps.getRate);
  assert.equal(p.onCostSave, deps.onCostSave);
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

/** What a page drew: every root it made and the props of every GanttApp it drew. */
interface Drawn {
  readonly roots: object[];
  readonly props: GanttAppProps[];
}

/** Nothing drawn yet. */
function makeDrawn(): Drawn {
  return { roots: [], props: [] };
}

/** A window for the page with the elements named in `ids`, what it draws written to `drawn`. */
function makeHost(ids: readonly string[], drawn: Drawn): Host {
  const ganttApp = (props: GanttAppProps): ReactElement => {
    drawn.props.push(props);
    return { type: 'GanttApp', props, key: null };
  };
  return {
    document: { getElementById: (id) => (ids.includes(id) ? { id } : null) },
    React: { createElement: (type, props) => type(props) },
    ReactDOM: {
      createRoot: (host) => {
        drawn.roots.push(host);
        return { render: () => undefined };
      },
    },
    Vikha: {
      GanttApp: ganttApp,
      SignIn: () => ({ type: 'SignIn', props: {}, key: null }),
      GanttSettings: { shared: ({ lang: _lang, theme: _theme, ...shared }) => shared },
    },
  };
}

/** The version the page shows: 0.8.0 from the server and the page, nothing to offer. */
const version = versionProps(
  null,
  { version: '0.8.0', build: '', builtAt: '' },
  { onUpdate: () => undefined, onCheck: () => Promise.resolve() },
);

/** The page's dependencies with a window, each settings change it hears written to `heard`. */
function makePageDeps(window: Host, heard: unknown[] = []): Parameters<typeof mountPage>[0] {
  return {
    ...deps,
    onSettings: (s) => {
      heard.push(s);
      return Promise.resolve();
    },
    window,
    versionProps: () => version,
    connections: () => ({}),
    workspace: () => ({}),
    team: () => ({ members: null, onMemberSave: () => Promise.reject(new Error('unused')) }),
    signedIn: null,
  };
}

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

void test('AC1: every drawn state offers help and feedback, exactly the one record, nothing of the workspace added', () => {
  const drawn = makeDrawn();
  const draw = mountPage(makePageDeps(makeHost(PAGE, drawn)));
  draw('loading', {});
  draw({ plan: null, strip: '', state: 'error', code: 'req-7f3a' }, null);
  assert.deepEqual(
    drawn.props.map((p) => p.feedback === FEEDBACK),
    [true, true],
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
  const drawn = makeDrawn();
  const members = [{ person: 'dev-1', role: 'finance' as const, state: 'active' as const }];
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    onRefresh: () => Promise.resolve({ data: prepare(plan()) }),
    team: () => ({ members, onMemberSave: () => Promise.reject(new Error('unused')) }),
  });
  draw('loading', {});
  assert.deepEqual(await drawn.props[0]?.onRefresh?.(), { data: { ...prepare(plan()), members } });
});

void test('every drawn state carries Connections and the workspace’s settings as the host has them at that draw', () => {
  const drawn = makeDrawn();
  const states = [{}, { mcp: { url: 'https://vikha.acme.example/mcp', clients: [] } }];
  const setups = [{}, { workspaceSetup: setupOf(makeWorkspaceView(), null) }];
  const draw = mountPage({
    ...makePageDeps(makeHost(PAGE, drawn)),
    connections: () => states.shift() ?? {},
    workspace: () => setups.shift() ?? {},
  });
  draw('loading', {});
  draw('loading', {});
  assert.deepEqual(
    drawn.props.map((p) => [p.mcp, p.workspaceSetup?.name]),
    [
      [undefined, undefined],
      [{ url: 'https://vikha.acme.example/mcp', clients: [] }, 'Acme'],
    ],
  );
});

void test('every draw hands GanttApp the shared domain’s rules, one object from draw to draw', () => {
  const drawn = drawLoadingThenReady();
  const [first, second] = drawn.props.map((p) => p.rules);
  assert.deepEqual([Object.keys(first ?? {}), first === second], [['expectedDue', 'weeklyLoad', 'checks'], true]);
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
    drawn.props.map((p) => [p.dataState, p.version === version.version]),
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
