// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of a workspace's test data: an invented workspace at Acme, and a key to seal its tokens with.
 *
 * @remarks
 * Pinned by `test/smoke/workspaceFactories.test.ts`.
 */
import type { WorkspaceAutomation, WorkspaceChange, WorkspaceHolidays } from '@vikha/domain';
import type { TeamToml } from '../src/domain/team.ts';
import type { Fixed } from '../src/domain/settingsRunning.ts';
import type { WorkspaceChanging, WorkspaceEntry } from '../src/application/workspacePorts.ts';
import type { Workspace, WorkspaceDraft, WorkspaceSecrets, WorkspaceSettings } from '../src/domain/workspace.ts';
import { makeEmail } from './factories.ts';

/** What Acme's workspace connects to: its tracker at acme.example. */
export function makeWorkspaceSettings(over: Partial<WorkspaceSettings> = {}): WorkspaceSettings {
  const tracker = { site: 'https://acme.example', projects: ['ACME'], email: 'pm@acme.example', prioritiesPage: '42' };
  return { tracker, ...over };
}

/** Acme's tokens: an invented tracker token. */
export function makeWorkspaceSecrets(over: Partial<WorkspaceSecrets> = {}): WorkspaceSecrets {
  return { trackerToken: 'token-1', ...over };
}

/** Acme's workspace before it is kept. */
export function makeWorkspaceDraft(over: Partial<WorkspaceDraft> = {}): WorkspaceDraft {
  return { name: 'Acme', settings: makeWorkspaceSettings(), secrets: makeWorkspaceSecrets(), ...over };
}

/** The change that keeps the workspace as its store has it but for these, with this line in its history (null: none). */
export function makeWorkspaceChanging(
  over: Partial<Workspace>,
  entry: WorkspaceEntry | null = null,
): WorkspaceChanging {
  return (kept) => ({ workspace: { ...kept, ...over }, entry });
}

/** The environment that sets Acme's workspace today: its tracker, account, token and priorities page. */
export function makeWorkspaceEnv(over: Readonly<Record<string, string>> = {}): Readonly<Record<string, string>> {
  return {
    ATLASSIAN_SITE: 'https://acme.example/',
    JIRA_PROJECT: 'ACME',
    ...{ ATLASSIAN_EMAIL: 'pm@acme.example', ATLASSIAN_API_TOKEN: 'token-1' },
    PRIORITIES_PAGE_ID: '42',
    ...over,
  };
}

/** Acme's team as it is kept: Dana, thirty hours a week, in Kyiv's time. */
export function makeTeamToml(over: Partial<TeamToml> = {}): TeamToml {
  return {
    timezone: 'Europe/Kyiv',
    person: [{ name: 'Dana', account: 'dev-1', week_hours: 30, aliases: [], away: [] }],
    ...over,
  };
}

/** Omar on a team as it is kept: twenty hours a week, by the address he signs in with. */
export function makeTeammate(): NonNullable<TeamToml['person']>[number] {
  return { name: 'Omar', account: 'dev-9', email: makeEmail('omar'), week_hours: 20, aliases: [], away: [] };
}

/** A 32-byte key, every byte the one given. */
export function makeKey(byte = 7): Buffer {
  return Buffer.alloc(32, byte);
}

/** An icon as the settings page sends it: a picture's address, `filler` letters longer than the shortest. */
export function makeIcon(filler = 0): string {
  return `data:image/png;base64,iVBORw0KGgo${'A'.repeat(filler)}`;
}

/** Poland's public holidays, Epiphany of 2027 worked on and the Saturday before it off for everyone. */
export function makeWorkspaceHolidays(over: Partial<WorkspaceHolidays> = {}): WorkspaceHolidays {
  return { country: 'PL', off: ['2027-01-06'], own: [{ date: '2027-01-02', name: 'Bridge day' }], ...over };
}

/**
 * A save that moves Acme's settings to Lumen Works: its tracker and Warsaw's time, Poland's holidays; no token, AI,
 * automation, icon or new address, its problems going to Vikha's developers.
 */
export function makeWorkspaceChange(over: Partial<WorkspaceChange> = {}): WorkspaceChange {
  const tracker = {
    site: 'https://lumen.example',
    email: 'pm@lumen.example',
    projects: ['LUMEN'],
    prioritiesPage: '7',
  };
  return {
    name: 'Lumen Works',
    tracker: { ...tracker, fields: null, statuses: null },
    token: null,
    timezone: 'Europe/Warsaw',
    holidays: makeWorkspaceHolidays(),
    ai: null,
    automations: [],
    problems: { to: 'github' },
    logo: null,
    address: null,
    ...over,
  };
}

/** A save from the window of Acme's kept workspace with every part left as the window shows it: in Kyiv's time, no holidays. */
export function makeWindowLeft(over: Partial<WorkspaceChange> = {}): WorkspaceChange {
  const { tracker } = makeWorkspaceSettings();
  return makeWorkspaceChange({
    name: 'Acme',
    tracker: { ...tracker, fields: null, statuses: null },
    timezone: 'Europe/Kyiv',
    holidays: { country: 'none', off: [], own: [] },
    ...over,
  });
}

/** A weekly status report drafted for every project, shown in the app. */
export function makeAutomation(over: Partial<WorkspaceAutomation> = {}): WorkspaceAutomation {
  const what = { trigger: 'weekly', action: 'draftReport', channel: 'inapp' } as const;
  return { id: 'auto-1', template: 'weeklyReport', on: true, ...what, kind: null, project: null, ...over };
}

/** An environment that sets every part, each as Lumen Works runs on it: its tracker, account, token and Warsaw. */
export function makeFixed(over: Fixed = {}): Fixed {
  const tracker = { site: 'https://lumen.example', project: 'LUMEN', email: 'pm@lumen.example', token: 'token-9' };
  return { ...tracker, prioritiesPage: '7', timezone: 'Europe/Warsaw', ...over };
}
