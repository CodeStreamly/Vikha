// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: the copy's real values with the parts the page keeps over them, what a save keeps,
 * and which changed parts are not kept yet.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keptOf, keptSetupOf, setupOf, unkeptParts } from '../../../src/application/setupParts.ts';
import { makeAutomation, makeKeptSetup, makeWorkspaceView } from '../../settingUp.ts';

void test('the window shows the copy’s real values, its own parts at their defaults until someone keeps them', () => {
  const tracker = {
    ...makeWorkspaceView().tracker,
    fields: { project: 'customfield_1', start: 'customfield_2' },
    statuses: { Doing: 'In Progress' as const, Review: 'In Review' as const, Gone: 'Canceled' as const },
  };
  assert.deepEqual(setupOf(makeWorkspaceView({ tracker }), null), {
    name: 'Acme',
    source: 'jira',
    jira: { site: 'https://acme.example', email: 'pm@acme.example', project: 'ACME', tokenSet: true },
    fields: { project: 'customfield_1', start: 'customfield_2' },
    statuses: { Doing: 'progress', Review: 'progress', Gone: 'canceled' },
    team: [{ id: 'dev-1', name: 'Dana', email: 'dana@acme.example', on: true, accounts: null }],
    calendar: 'time-off@acme.example',
    priorities: '42',
    tz: 'Europe/Kyiv',
    currency: 'USD',
    holidays: 'none',
    github: { on: false, repos: [] },
    ai: { on: false, provider: 'anthropic' },
  });
});

void test('a tracker with no project, its usual fields and statuses shows none of them', () => {
  const tracker = { ...makeWorkspaceView().tracker, project: '', tokenSet: false };
  const shown = setupOf(makeWorkspaceView({ tracker }), null);
  assert.deepEqual([shown.jira.project, shown.jira.tokenSet, shown.fields, shown.statuses], [null, false, {}, {}]);
});

void test('the parts the page keeps are shown over the defaults', () => {
  const shown = setupOf(makeWorkspaceView(), makeKeptSetup({ logKeep: '90', fireflies: { on: false } }));
  assert.deepEqual(
    [shown.currency, shown.holidays, shown.logKeep, shown.fireflies, shown.name],
    ['EUR', 'PL', '90', { on: false }, 'Acme'],
  );
});

void test('a save keeps only the page’s own parts', () => {
  const next = { ...setupOf(makeWorkspaceView(), null), currency: 'EUR', logKeep: 'forever' as const, name: 'Lumen' };
  assert.deepEqual(keptOf(next), { currency: 'EUR', holidays: 'none', logKeep: 'forever' });
});

void test('a save that changes only the page’s own parts, or nothing, leaves nothing unkept', () => {
  const shown = setupOf(makeWorkspaceView(), null);
  const changed = { ...shown, currency: 'EUR', holidays: 'PL', fireflies: { on: false }, logKeep: '1095' as const };
  assert.deepEqual([unkeptParts(shown, makeWorkspaceView()), unkeptParts(changed, makeWorkspaceView())], [[], []]);
});

void test('the window’s save, an empty token dropped and the default AI added, leaves nothing unkept', () => {
  const shown = setupOf(makeWorkspaceView(), null);
  const saved = { ...shown, jira: { ...shown.jira, token: '' }, ai: { on: false, provider: 'anthropic' as const } };
  assert.deepEqual(unkeptParts(saved, makeWorkspaceView()), []);
});

void test('a change to what the copy runs on, a typed token, the AI or an automation is named as not kept', () => {
  const shown = setupOf(makeWorkspaceView(), null);
  const renamed = { ...shown, name: 'Lumen', jira: { ...shown.jira, token: 'typed' }, tz: 'Europe/Warsaw' };
  const next = {
    ...renamed,
    team: [],
    ai: { on: true, provider: 'anthropic' as const },
    automations: [makeAutomation()],
  };
  assert.deepEqual(unkeptParts(next, makeWorkspaceView()), ['name', 'jira', 'team', 'tz', 'ai', 'automations']);
});

void test('the kept part read back from the shared settings takes only what it knows', () => {
  const read = [
    keptSetupOf({ ...makeKeptSetup(), token: 'x' }),
    keptSetupOf({ currency: 7, holidays: null, logKeep: 'ever', fireflies: { on: 'yes' } }),
    keptSetupOf('none'),
    keptSetupOf(undefined),
    keptSetupOf(null),
  ];
  assert.deepEqual(read, [
    { currency: 'EUR', holidays: 'PL', logKeep: '365', fireflies: { on: true } },
    {},
    null,
    null,
    null,
  ]);
});
