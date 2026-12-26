// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: the copy's real values with the parts the page keeps over them, what a save keeps,
 * which changed parts are not kept, and which the copy's environment sets.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceView } from '@vikha/domain';
import { changeOf } from '../../../src/application/setupChange.ts';
import { fixedTouched, keptOf, keptSetupOf, setupOf, unkeptParts } from '../../../src/application/setupParts.ts';
import { makeAutomation, makeIcon, makeKeptSetup, makeWorkspaceView } from '../../settingUp.ts';

void test('the window shows the copy’s real values, its own parts at their defaults until someone keeps them', () => {
  const tracker = {
    ...makeWorkspaceView().tracker,
    fields: { project: 'customfield_1', start: 'customfield_2' },
    statuses: { Doing: 'In Progress' as const, Review: 'In Review' as const, Gone: 'Canceled' as const },
  };
  assert.deepEqual(setupOf(makeWorkspaceView({ tracker }), null), {
    name: 'Acme',
    source: 'jira',
    logo: null,
    address: 'acme',
    jira: { site: 'https://acme.example', email: 'pm@acme.example', projects: ['ACME'], tokenSet: true },
    fields: { project: 'customfield_1', start: 'customfield_2' },
    statuses: { Doing: 'progress', Review: 'progress', Gone: 'canceled' },
    resolutions: {},
    team: [{ id: 'dev-1', name: 'Dana', email: 'dana@acme.example', on: true, accounts: null }],
    ...{ calendar: 'time-off@acme.example', teamCalendar: null },
    priorities: '42',
    tz: 'Europe/Kyiv',
    currency: 'USD',
    holidays: 'PL',
    daysOff: { off: ['2027-01-06'], own: [{ date: '2027-01-02', name: 'Bridge day' }] },
    github: { on: false, repos: [] },
    ai: { on: false, provider: 'anthropic' },
    automations: [],
    problems: { to: 'github', link: '', email: '' },
  });
});

void test('the AI and the automations the copy keeps are shown as kept', () => {
  const ai = { on: false, provider: 'anthropic' as const, model: 'haiku' as const };
  const shown = setupOf(makeWorkspaceView({ ai, automations: [makeAutomation()] }), null);
  assert.deepEqual([shown.ai, shown.automations], [ai, [makeAutomation()]]);
});

void test('a tracker with no project, its usual fields and statuses shows none of them', () => {
  const tracker = { ...makeWorkspaceView().tracker, projects: [], tokenSet: false };
  const shown = setupOf(makeWorkspaceView({ tracker }), null);
  assert.deepEqual([shown.jira.projects, shown.jira.tokenSet, shown.fields, shown.statuses], [[], false, {}, {}]);
});

void test('the parts the page keeps are shown over the defaults', () => {
  const shown = setupOf(makeWorkspaceView(), makeKeptSetup({ logKeep: '90', fireflies: { on: false } }));
  assert.deepEqual([shown.currency, shown.logKeep, shown.fireflies, shown.name], ['EUR', '90', { on: false }, 'Acme']);
});

void test('a save keeps only the page’s own parts', () => {
  const next = { ...setupOf(makeWorkspaceView(), null), currency: 'EUR', logKeep: 'forever' as const, name: 'Lumen' };
  assert.deepEqual(keptOf(next), { currency: 'EUR', logKeep: 'forever' });
});

void test('a save that changes only the page’s own parts, or nothing, leaves nothing unkept', () => {
  const shown = setupOf(makeWorkspaceView(), null);
  const changed = { ...shown, currency: 'EUR', fireflies: { on: false }, logKeep: '1095' as const };
  assert.deepEqual([unkeptParts(shown, makeWorkspaceView()), unkeptParts(changed, makeWorkspaceView())], [[], []]);
});

void test('the window’s save, an empty token dropped and the default AI added, leaves nothing unkept', () => {
  const shown = setupOf(makeWorkspaceView(), null);
  const saved = { ...shown, jira: { ...shown.jira, token: '' }, ai: { on: false, provider: 'anthropic' as const } };
  assert.deepEqual(unkeptParts(saved, makeWorkspaceView()), []);
});

void test('#432: the settings page’s save, its own empty parts put in as it opened, leaves nothing unkept', () => {
  const { logo: _logo, resolutions: _resolutions, ...shown } = setupOf(makeWorkspaceView(), null);
  const opened = { ...shown, logo: null, resolutions: {} };
  const picked = { ...opened, jira: { ...opened.jira, projects: ['LUMEN'], project: null } };
  assert.deepEqual([unkeptParts(opened, makeWorkspaceView()), unkeptParts(picked, makeWorkspaceView())], [[], []]);
});

void test('#432: a resolution’s meaning and a key’s last day are named as not kept, every project or several are not', () => {
  const view = makeWorkspaceView();
  const shown = setupOf(view, null);
  const changes = [
    { resolutions: { Declined: 'canceled' as const } },
    { jira: { ...shown.jira, projects: 'all' as const } },
    { jira: { ...shown.jira, projects: ['ACME', 'LUMEN'] } },
    { jira: { ...shown.jira, until: '2027-03-01' } },
  ];
  assert.deepEqual(
    changes.map((change) => unkeptParts({ ...shown, ...change }, view)),
    [['resolutions'], [], [], ['jira']],
  );
});

void test('#729: where a workspace with no tracker keeps its tasks is named as not kept, not shown as saved', () => {
  const view = makeWorkspaceView();
  assert.deepEqual(unkeptParts({ ...setupOf(view, null), tasksIn: 'vikha' }, view), ['tasksIn']);
});

void test('a change to the name, the tracker, its token, the time zone and the automations is kept', () => {
  const shown = setupOf(makeWorkspaceView(), null);
  const jira = { ...shown.jira, site: 'https://lumen.example', token: 'typed', tokenSet: true };
  const next = { ...shown, name: 'Lumen', jira, tz: 'Europe/Warsaw', automations: [makeAutomation()] };
  assert.deepEqual(
    unkeptParts({ ...next, fields: { project: 'customfield_1', start: 'customfield_2' } }, makeWorkspaceView()),
    [],
  );
});

void test('#425 AC3: another country, a day worked on and a day added are asked of the server, and nothing is left unkept', () => {
  const view = makeWorkspaceView();
  const daysOff = {
    off: ['2026-12-25'],
    own: [{ date: '2026-12-31', name: { ru: 'R', uk: 'U', en: 'Office closed' } }],
  };
  const next = { ...setupOf(view, null), holidays: 'DE', daysOff };
  const own = [{ date: '2026-12-31', name: 'Office closed' }];
  assert.deepEqual(changeOf(next, view).holidays, { country: 'DE', off: ['2026-12-25'], own });
  assert.deepEqual(unkeptParts({ ...next, daysOff: { ...daysOff, own } }, view), []);
});

void test('#425: a setup that says nothing of the days off asks for them as the workspace holds them', () => {
  const view = makeWorkspaceView();
  const { daysOff: _daysOff, ...next } = setupOf(view, null);
  const own = [{ date: '2027-01-02', name: 'Bridge day' }];
  assert.deepEqual(changeOf(next, view).holidays, { country: 'PL', off: ['2027-01-06'], own });
});

void test('the team, the AI turned on, a status in the backlog and a due field are named as not kept, in order', () => {
  const shown = setupOf(makeWorkspaceView(), null);
  const next = {
    ...shown,
    team: [],
    ai: { on: true, provider: 'anthropic' as const },
    statuses: { Ideas: 'backlog' as const },
    fields: { project: 'customfield_1', start: 'customfield_2', due: 'duedate' },
  };
  assert.deepEqual(unkeptParts(next, makeWorkspaceView()), ['fields', 'statuses', 'team', 'ai']);
});

void test('a part the environment sets is touched only when the save sets it otherwise than it runs', () => {
  const view = makeWorkspaceView({ fixed: ['site', 'token', 'timezone'] });
  const asIs = changeOf(setupOf(view, null), view);
  const moved = { ...asIs, tracker: { ...asIs.tracker, site: 'https://lumen.example' }, token: 'token-2' };
  assert.deepEqual(
    [fixedTouched(asIs, view), fixedTouched(moved, view), fixedTouched(moved, makeWorkspaceView())],
    [[], ['site', 'token'], []],
  );
});

void test('the kept part read back from the shared settings takes only what it knows', () => {
  const read = [
    keptSetupOf({ ...makeKeptSetup(), token: 'x', holidays: 'UA' }),
    keptSetupOf({ currency: 7, logKeep: 'ever', fireflies: { on: 'yes' } }),
    keptSetupOf('none'),
    keptSetupOf(undefined),
    keptSetupOf(null),
  ];
  assert.deepEqual(read, [{ currency: 'EUR', logKeep: '365', fireflies: { on: true } }, {}, null, null, null]);
});

/** The copy's settings with no tracker account at all, unless told a part of one. */
function makeUnconnected(part: Partial<WorkspaceView['tracker']> = {}): WorkspaceView {
  const { fields, statuses } = makeWorkspaceView().tracker;
  const tracker = { site: '', email: '', projects: [], prioritiesPage: '', tokenSet: false, fields, statuses, ...part };
  return makeWorkspaceView({ tracker });
}

void test('#378: with no part of a tracker account the tracker is shown as not connected, with any part as the source', () => {
  const views = [
    makeUnconnected(),
    makeUnconnected({ site: 'https://acme.example' }),
    makeUnconnected({ email: 'pm@acme.example' }),
    makeUnconnected({ projects: ['ACME'] }),
    makeUnconnected({ projects: 'all' }),
    makeUnconnected({ tokenSet: true }),
  ];
  assert.deepEqual(
    views.map((view) => setupOf(view, null).source),
    ['vikha', 'jira', 'jira', 'jira', 'jira', 'jira'],
  );
});

void test('#378: connecting the first tracker is kept, and so is a save that connects none', () => {
  const shown = setupOf(makeUnconnected(), null);
  const { jira } = setupOf(makeWorkspaceView(), null);
  const connected = { ...shown, source: 'jira' as const, jira: { ...jira, token: 'typed' } };
  assert.deepEqual(
    [unkeptParts(connected, makeUnconnected()), unkeptParts({ ...shown, name: 'Lumen' }, makeUnconnected())],
    [[], []],
  );
});

void test('#387 AC6: the window shows the icon the copy keeps, and a save that puts one in or takes it away is kept', () => {
  const [bare, iconed] = [makeWorkspaceView(), makeWorkspaceView({ logo: makeIcon() })];
  const [put, taken] = [
    { ...setupOf(bare, null), logo: makeIcon() },
    { ...setupOf(iconed, null), logo: null },
  ];
  assert.deepEqual(
    [setupOf(iconed, null).logo, unkeptParts(put, bare), unkeptParts(taken, iconed)],
    [makeIcon(), [], []],
  );
});

void test('#387 AC1: the window shows the workspace’s own part of its address, and a save that gives another is kept', () => {
  const view = makeWorkspaceView();
  const shown = setupOf(view, null);
  const { address, ...without } = shown;
  assert.deepEqual([address, unkeptParts({ ...shown, address: 'lumen' }, view)], ['acme', []]);
  assert.deepEqual(unkeptParts({ ...without, address: 'acme', name: 'Lumen Works' }, view), []);
});
