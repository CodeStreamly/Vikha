// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's test data for the workspace's settings window, invented: Acme's workspace as the server answers it. */
import type { WorkspaceView } from '@vikha/domain';
import type { GanttAutomation } from '../../design-system/index.d.ts';
import type { KeptSetup } from '../src/application/setupParts.ts';

/**
 * Acme's workspace as the copy runs on it: its tracker at acme.example with a token set, a calendar, Kyiv's time and
 * Dana on the team; `over` changes some of it.
 */
export function makeWorkspaceView(over: Partial<WorkspaceView> = {}): WorkspaceView {
  return {
    name: 'Acme',
    tracker: {
      site: 'https://acme.example',
      email: 'pm@acme.example',
      project: 'ACME',
      prioritiesPage: '42',
      tokenSet: true,
      fields: null,
      statuses: null,
    },
    calendar: 'time-off@acme.example',
    timezone: 'Europe/Kyiv',
    team: [{ id: 'dev-1', name: 'Dana', email: 'dana@acme.example' }],
    ...over,
  };
}

/** The parts of the setup the page keeps, each set: euros, Poland's holidays, a year of log, Fireflies on. */
export function makeKeptSetup(over: KeptSetup = {}): KeptSetup {
  return { currency: 'EUR', holidays: 'PL', logKeep: '365', fireflies: { on: true }, ...over };
}

/** A daily digest in the app for every project, switched on; `over` changes some of it. */
export function makeAutomation(over: Partial<GanttAutomation> = {}): GanttAutomation {
  return {
    id: null,
    template: null,
    on: true,
    trigger: 'daily',
    kind: null,
    project: null,
    action: 'digest',
    channel: 'inapp',
    ...over,
  };
}
