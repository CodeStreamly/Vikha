// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of a workspace's test data: an invented workspace at Acme, and a key to seal its tokens with.
 *
 * @remarks
 * Pinned by `test/smoke/workspaceFactories.test.ts`.
 */
import type { TeamToml } from '../src/domain/team.ts';
import type { WorkspaceDraft, WorkspaceSecrets, WorkspaceSettings } from '../src/domain/workspace.ts';

/** What Acme's workspace connects to: its tracker at acme.example, its time off calendar. */
export function makeWorkspaceSettings(over: Partial<WorkspaceSettings> = {}): WorkspaceSettings {
  const tracker = { site: 'https://acme.example', project: 'ACME', email: 'pm@acme.example', prioritiesPage: '42' };
  return { tracker, timeOff: { calendarId: 'time-off@acme.example' }, ...over };
}

/** Acme's tokens: an invented tracker token, no calendar address. */
export function makeWorkspaceSecrets(over: Partial<WorkspaceSecrets> = {}): WorkspaceSecrets {
  return { trackerToken: 'token-1', timeOffAddress: '', ...over };
}

/** Acme's workspace before it is kept. */
export function makeWorkspaceDraft(over: Partial<WorkspaceDraft> = {}): WorkspaceDraft {
  return { name: 'Acme', settings: makeWorkspaceSettings(), secrets: makeWorkspaceSecrets(), ...over };
}

/** The environment that sets Acme's workspace today: its tracker, account, token, priorities page and calendar. */
export function makeWorkspaceEnv(over: Readonly<Record<string, string>> = {}): Readonly<Record<string, string>> {
  return {
    ATLASSIAN_SITE: 'https://acme.example/',
    JIRA_PROJECT: 'ACME',
    ATLASSIAN_EMAIL: 'pm@acme.example',
    ATLASSIAN_API_TOKEN: 'token-1',
    PRIORITIES_PAGE_ID: '42',
    TIME_OFF_CALENDAR_ID: 'time-off@acme.example',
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

/** A 32-byte key, every byte the one given. */
export function makeKey(byte = 7): Buffer {
  return Buffer.alloc(32, byte);
}
