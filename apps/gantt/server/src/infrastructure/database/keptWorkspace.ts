// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's settings and tokens as the database keeps them, validated as they are read back.
 *
 * @remarks
 * The tracker's projects are kept twice: as `projects`, and as `project`, the one a release from before `projects`
 * reads, since an update that does not start goes back to that release on the same data. Settings kept with `project`
 * alone are that release's: one project, told by a field where its tasks carry it. Both go no sooner than two weeks after the release that
 * brings `projects`.
 */
import { oneProject, projectsIn } from '@vikha/domain';
import { z } from 'zod';
import {
  AI,
  AUTOMATIONS,
  HOLIDAYS,
  KEPT_WAY,
  LOGO,
  PROBLEMS,
  TRACKER_PROJECTS,
  TRACKER_STATUSES,
} from '../../common/workspaceSettings.ts';
import type { TrackerFields, TrackerSettings, WorkspaceSecrets, WorkspaceSettings } from '../../domain/workspace.ts';
import { USUAL_SHAPE } from '../atlassian/shape.ts';
import { TEAM } from '../parse.ts';

/** The team's calendar an account connected; its key is among the tokens. */
const CONNECTED = z.object({
  account: z.string(),
  client: z.string(),
  calendars: z.array(z.object({ id: z.string(), name: z.string(), right: z.enum(['write', 'read']) })),
  id: z.string(),
  by: z.string(),
});

/** The owner's last pass of the test of the copy's sign-in. */
const SIGN_IN_PASS = z.object({
  ...{ client: z.string(), name: z.string(), email: z.string() },
  ...{ domain: z.string().nullable(), at: z.string() },
});

/** The projects chosen and what a project is, as the one project kept before `projects` means them. */
function choiceBefore(project: string, fields: TrackerFields | undefined): Pick<TrackerSettings, 'projects' | 'way'> {
  if (project === '') return { projects: [] };
  return { projects: projectsIn(project), way: { by: 'carried', field: (fields ?? USUAL_SHAPE.fields).project } };
}

/** The tracker as kept. */
export const TRACKER = z
  .object({
    site: z.string(),
    project: z.string().default(''),
    projects: TRACKER_PROJECTS.optional(),
    way: KEPT_WAY.optional(),
    email: z.string(),
    prioritiesPage: z.string(),
    fields: z.object({ project: z.string(), start: z.string() }).optional(),
    statuses: TRACKER_STATUSES.optional(),
  })
  .transform(({ project, projects, ...tracker }): TrackerSettings => {
    return projects === undefined ? { ...tracker, ...choiceBefore(project, tracker.fields) } : { ...tracker, projects };
  });

/** A workspace's settings as kept. */
export const SETTINGS: z.ZodType<WorkspaceSettings> = z.object({
  tracker: TRACKER,
  timeOff: z.object({ calendarId: z.string(), connected: CONNECTED.optional() }),
  team: TEAM.optional(),
  origin: z.enum(['environment', 'demo', 'made']).optional(),
  owner: z.string().optional(),
  ownerAccount: z.string().optional(),
  signInPass: SIGN_IN_PASS.optional(),
  ownerName: z.string().optional(),
  madeOn: z.iso.date().optional(),
  caughtUpTo: z.iso.date().optional(),
  ai: AI.optional(),
  automations: AUTOMATIONS.optional(),
  matches: z.record(z.string(), z.string().nullable()).optional(),
  ...{ problems: PROBLEMS.optional(), holidays: HOLIDAYS.optional() },
  logo: LOGO.optional(),
});

/** The text a workspace's settings are kept as, its projects also as the release before reads them. */
export function settingsText({ tracker, ...settings }: WorkspaceSettings): string {
  return JSON.stringify({ ...settings, tracker: { ...tracker, project: oneProject(tracker.projects) } });
}

/** A workspace's tokens, once opened. */
export const SECRETS: z.ZodType<WorkspaceSecrets> = z.object({
  trackerToken: z.string(),
  timeOffAddress: z.string(),
  calendarKey: z.string().optional(),
});

/** No tokens at all. */
export const NO_SECRETS: WorkspaceSecrets = { trackerToken: '', timeOffAddress: '' };

/**
 * Whether none of these tokens is set.
 *
 * @remarks
 * Every token the type holds is counted, one added later too. They are read off a copy because an interface's own
 * values come back as `any`.
 */
export function isNone(secrets: WorkspaceSecrets): boolean {
  return Object.values({ ...secrets }).every((secret) => secret === undefined || secret === '');
}
