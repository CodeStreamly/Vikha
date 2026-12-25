// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's factories of a workspace's settings: each one's defaults written out, a fresh object on every call. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeAutomation, makeKeptSetup, makeWorkspaceChange, makeWorkspaceView } from '../settingUp.ts';

void test('a workspace is Acme on its tracker with a token set, Kyiv’s time, Dana on the team; fresh each call', () => {
  const view = makeWorkspaceView();
  assert.deepEqual(
    [
      view.name,
      view.tracker.site,
      view.tracker.projects,
      view.tracker.tokenSet,
      view.calendar,
      view.timezone,
      view.team,
    ],
    [
      'Acme',
      'https://acme.example',
      ['ACME'],
      true,
      'time-off@acme.example',
      'Europe/Kyiv',
      [{ id: 'dev-1', name: 'Dana', email: 'dana@acme.example' }],
    ],
  );
  assert.deepEqual(
    [makeWorkspaceView({ name: 'Lumen Works' }).name, makeWorkspaceView().tracker.email],
    ['Lumen Works', 'pm@acme.example'],
  );
  assert.notEqual(makeWorkspaceView().team, makeWorkspaceView().team);
  assert.deepEqual([view.ai, view.automations, view.fixed], [null, [], []]);
});

void test('a save renames Acme to Lumen Works in Warsaw’s time, its tracker as it runs; an override changes its field', () => {
  const change = makeWorkspaceChange();
  assert.deepEqual(
    [change.name, change.timezone, change.token, change.tracker.site, change.tracker.prioritiesPage],
    ['Lumen Works', 'Europe/Warsaw', null, 'https://acme.example', '42'],
  );
  assert.deepEqual(makeWorkspaceChange({ token: 'token-2' }), { ...makeWorkspaceChange(), token: 'token-2' });
});

void test('the kept setup is euros, a year of log and Fireflies on; an automation a daily digest in the app', () => {
  assert.deepEqual(makeKeptSetup(), { currency: 'EUR', logKeep: '365', fireflies: { on: true } });
  assert.deepEqual(makeKeptSetup({ currency: 'USD' }).currency, 'USD');
  assert.deepEqual(
    [makeAutomation().trigger, makeAutomation().action, makeAutomation().channel, makeAutomation({ on: false }).on],
    ['daily', 'digest', 'inapp', false],
  );
  assert.notEqual(makeKeptSetup().fireflies, makeKeptSetup().fireflies);
});
