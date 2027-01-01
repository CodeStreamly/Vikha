// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The table of roles written out: every kind of data with the acts and the reaches it offers, and everything each ready
 * role opens.
 *
 * @remarks
 * That it is the design system's table too is compared by the server's `rolesOfDesign.test.ts`; here each cell stands by
 * itself, so a right given or taken by a slip is seen without the design system.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ROLE_KINDS, ROLES_READY, type ReadyRole } from '../src/roleKinds.ts';
import { readyRole } from '../src/roles.ts';
import { opened } from './roleSpaces.ts';

test('each kind of data is somebody’s record, in an area, with the acts and the reaches a role is ticked for', () => {
  const rows = ROLE_KINDS.map(
    ({ id, of, area, acts, whose }) => `${id} ${of} ${area}: ${acts.join(' ')} @${whose.join(' ')}`,
  );
  assert.deepEqual(rows, [
    'charters project chart: see create change decide @all projects',
    'plan project chart: see create change decide @all projects',
    'scope project chart: see create change delete decide @all projects',
    'requests project chart: see create change delete decide @all projects',
    'acceptance project chart: see change decide @all projects',
    'reports project chart: see create change @all projects',
    'tasks project tasks: see create change delete @all projects own',
    'meetings project meetings: see create change @all projects',
    'risks project chart: see create change delete @all projects',
    'knowledge project chart: see create change delete @all projects',
    'agents project chart: see change @all projects',
    'payments project money: see create change delete decide @all projects',
    'costs project money: see create change delete @all projects',
    'contracts person money: see create change delete @all projects people own',
    'team project load: see create change delete @all projects',
    'people person people: see create change delete @all projects people own',
    'load person load: see @all projects people own',
    'timeOff person timeOff: see create change delete decide @all projects people own',
    'clients project people: see create change delete @all projects',
    'log space log: see @all projects own',
    'settings space settings: see change @all',
    'roles space settings: see create change delete @all',
  ]);
});

/** Everything each ready role opens. */
const OPENS: readonly (readonly [ReadyRole, readonly string[]])[] = [
  [
    'manager',
    [
      'charters see create change @projects',
      'plan see create change decide @projects',
      'scope see create change delete decide @projects',
      'requests see create change decide @projects',
      'acceptance see change decide @projects',
      'reports see create change @projects',
      'tasks see create change delete @projects',
      'meetings see create change @projects',
      'risks see create change delete @projects',
      'knowledge see create change delete @projects',
      'agents see change @projects',
      'payments see create change @projects',
      'costs see create change @projects',
      'team see create change delete @projects',
      'people see @projects',
      'load see @projects',
      'timeOff see create change delete decide @projects',
      'clients see create change delete @projects',
      'log see @projects',
    ],
  ],
  [
    'sponsor',
    [
      'charters see decide @projects',
      'plan see decide @projects',
      'scope see @projects',
      'requests see decide @projects',
      'acceptance see @projects',
      'reports see @projects',
      'risks see @projects',
      'knowledge see @projects',
      'payments see @projects',
      'costs see @projects',
      'team see @projects',
      'clients see @projects',
    ],
  ],
  [
    'client',
    [
      'charters see decide @projects',
      'requests see decide @projects',
      'acceptance see decide @projects',
      'reports see @projects',
    ],
  ],
  [
    'product',
    [
      'charters see @projects',
      'plan see @projects',
      'scope see create change delete decide @projects',
      'requests see create change @projects',
      'acceptance see change decide @projects',
      'reports see @projects',
      'tasks see create change delete @projects',
      'meetings see create change @projects',
      'risks see create change @projects',
      'knowledge see create change @projects',
      'agents see @projects',
      'team see @projects',
      'clients see @projects',
    ],
  ],
  [
    'member',
    [
      'charters see @projects',
      'plan see @projects',
      'scope see @projects',
      'requests see @projects',
      'acceptance see @projects',
      'reports see @projects',
      'tasks see create change delete @projects',
      'meetings see create change @projects',
      'risks see @projects',
      'knowledge see @projects',
      'agents see @projects',
      'team see @projects',
      'people see @projects',
      'load see @projects',
      'timeOff see @projects',
      'clients see @projects',
    ],
  ],
  [
    'resources',
    [
      'charters see @projects',
      'plan see @projects',
      'team see create change delete @projects',
      'people see create change delete @people',
      'load see @people',
      'timeOff see create change delete decide @people',
    ],
  ],
  [
    'office',
    [
      'charters see @projects',
      'plan see @projects',
      'scope see @projects',
      'requests see @projects',
      'acceptance see @projects',
      'reports see create change @projects',
      'tasks see @projects',
      'meetings see @projects',
      'risks see create change @projects',
      'knowledge see create change delete @projects',
      'agents see @projects',
      'team see @projects',
      'people see @all',
      'load see @all',
      'timeOff see @all',
      'clients see @projects',
      'log see @projects',
      'settings see @all',
    ],
  ],
  [
    'observer',
    [
      'charters see @projects',
      'plan see @projects',
      'scope see @projects',
      'requests see @projects',
      'acceptance see @projects',
      'reports see @projects',
      'tasks see @projects',
      'risks see @projects',
      'team see @projects',
    ],
  ],
  [
    'finance',
    [
      'charters see @projects',
      'plan see @projects',
      'scope see @projects',
      'requests see @projects',
      'acceptance see @projects',
      'reports see @projects',
      'tasks see @projects',
      'risks see @projects',
      'knowledge see @projects',
      'agents see @projects',
      'payments see create change delete decide @projects',
      'costs see create change delete @projects',
      'contracts see create change delete @all',
      'team see @projects',
      'people see @projects',
      'load see @projects',
      'timeOff see @projects',
      'clients see @projects',
    ],
  ],
];

test.each(OPENS)('a ready «%s» opens this and nothing else', (id, opens) => {
  assert.deepEqual(opened(readyRole(id)), opens);
});

test('these are the ready roles there are, in the order they are offered', () => {
  assert.deepEqual(
    ROLES_READY,
    OPENS.map(([id]) => id),
  );
});

test('a reach apart from the usual one stands in the ready role itself, as the page is sent it', () => {
  const reaches = (['resources', 'office', 'finance'] as const).map((id) => {
    const { people, load, timeOff, contracts } = readyRole(id).can;
    return [people, load, timeOff, contracts].map((row) => row?.whose);
  });
  assert.deepEqual(reaches, [
    ['people', 'people', 'people', undefined],
    ['all', 'all', 'all', undefined],
    ['projects', 'projects', 'projects', 'all'],
  ]);
});
