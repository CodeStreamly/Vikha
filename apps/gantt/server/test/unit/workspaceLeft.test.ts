// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the workspace's settings by a person limited to some projects: it is kept while every part but the
 * automations is left as the window shows it, and then sets the automations alone; it is refused whole otherwise.
 */
import assert from 'node:assert/strict';
import { USUAL_AI, type WorkspaceChange } from '@vikha/domain';
import { test } from 'vitest';
import { OutOfReachError } from '../../src/domain/seen.ts';
import type { Fixed } from '../../src/domain/settingsRunning.ts';
import type { Workspace } from '../../src/domain/workspace.ts';
import { settingsSaved } from '../../src/domain/workspaceChange.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import {
  makeAutomation,
  makeFixed,
  makeIcon,
  makeSaver,
  makeWindowLeft,
  makeWorkspaceHolidays,
  makeWorkspaceSettings,
} from '../workspaces.ts';
import { rightsOn } from '../rights.ts';

/** An automation of the site, the one project the person sees. */
const SITE = makeAutomation({ id: 'site', project: 'site' });

/** Every part of a save but the automations, each set otherwise than the kept workspace's window shows it. */
function makeChangedParts(): Readonly<Record<keyof Omit<WorkspaceChange, 'automations'>, Partial<WorkspaceChange>>> {
  return {
    name: { name: 'Lumen Works' },
    logo: { logo: makeIcon() },
    address: { address: 'lumen-works' },
    tracker: { tracker: { ...makeWindowLeft().tracker, statuses: { Doing: 'In Progress' } } },
    token: { token: 'token-1' },
    calendar: { calendar: '' },
    teamCalendar: { teamCalendar: 'off' },
    timezone: { timezone: 'Europe/Warsaw' },
    holidays: { holidays: makeWorkspaceHolidays() },
    ai: { ai: { ...USUAL_AI, sessions: 'own' } },
    problems: { problems: { to: 'off' } },
  };
}

/** The workspace after this save by one limited to the site, over the one held in a copy whose environment sets these. */
function savedBySite(change: WorkspaceChange, held = makeKeptWorkspace(), fixed: Fixed = {}): Workspace {
  return settingsSaved(change, makeEmail(), makeSaver({ rights: rightsOn(['site']) }))(held, fixed);
}

/** What the save by one limited to the site is refused with; null when it is kept. */
function refusalOf(change: WorkspaceChange): string | null {
  try {
    savedBySite(change);
    return null;
  } catch (error: unknown) {
    return error instanceof OutOfReachError ? error.message : String(error);
  }
}

test('a person limited to the site who changes any part of the workspace’s settings is refused', () => {
  const parts = Object.values(makeChangedParts());
  const refused = "Only a person who sees every project changes the workspace's settings";
  assert.deepEqual(
    parts.map((part) => refusalOf(makeWindowLeft({ automations: [SITE], ...part }))),
    Array(11).fill(refused),
  );
});

test('a person limited to the site who leaves the settings as shown saves its automations, the rest untouched', () => {
  const held = makeKeptWorkspace();
  const next = savedBySite(makeWindowLeft({ automations: [SITE] }), held);
  assert.deepEqual(next, { ...held, settings: { ...held.settings, automations: [SITE] } });
});

test('settings kept in full are left when sent as kept, whatever the order of their fields', () => {
  const tracker = {
    ...makeWorkspaceSettings().tracker,
    fields: { project: 'customfield_1', start: 'customfield_2' },
    statuses: { Doing: 'In Progress', Ready: 'To Do' } as const,
  };
  const kept = { logo: makeIcon(), ai: { ...USUAL_AI, sessions: 'own' }, problems: { to: 'off' } } as const;
  const holidays = makeWorkspaceHolidays();
  const held = makeKeptWorkspace({
    settings: makeWorkspaceSettings({ team: makeSeedTeam(), tracker, holidays, ...kept }),
  });
  const statuses = { Ready: 'To Do', Doing: 'In Progress' } as const;
  const sent = makeWindowLeft({ automations: [SITE], tracker: { ...tracker, statuses }, holidays, ...kept });
  assert.deepEqual(savedBySite(sent, held).settings, { ...held.settings, automations: [SITE] });
});

test('settings the environment sets are left when sent as the copy runs on them', () => {
  const { site = '', project = '', email = '', prioritiesPage = '', calendar = '', timezone = '' } = makeFixed();
  const tracker = { ...makeWindowLeft().tracker, site, projects: [project], email, prioritiesPage };
  const sent = { ...makeWindowLeft({ automations: [SITE] }), tracker, calendar, timezone };
  const held = makeKeptWorkspace();
  assert.deepEqual(savedBySite(sent, held, makeFixed()), {
    ...held,
    settings: { ...held.settings, automations: [SITE] },
  });
});

test('an AI not said, or sent as the window shows one never saved, and the address the workspace has are left', () => {
  const asked = [makeWindowLeft({ ai: null }), makeWindowLeft({ ai: USUAL_AI }), makeWindowLeft({ address: 'acme' })];
  assert.deepEqual(
    asked.map((change) => refusalOf(change)),
    [null, null, null],
  );
});
