// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A workspace's settings and tokens as the database keeps them, validated as they are read back. */
import { z } from 'zod';
import { AI, AUTOMATIONS, HOLIDAYS, LOGO, PROBLEMS, TRACKER_STATUSES } from '../../common/workspaceSettings.ts';
import type { WorkspaceSecrets, WorkspaceSettings } from '../../domain/workspace.ts';
import { TEAM } from '../parse.ts';

/** The team's calendar an account connected; its key is among the tokens. */
const CONNECTED = z.object({
  account: z.string(),
  client: z.string(),
  calendars: z.array(z.object({ id: z.string(), name: z.string(), right: z.enum(['write', 'read']) })),
  id: z.string(),
  by: z.string(),
});

/** A workspace's settings as kept. */
export const SETTINGS: z.ZodType<WorkspaceSettings> = z.object({
  tracker: z.object({
    site: z.string(),
    project: z.string(),
    email: z.string(),
    prioritiesPage: z.string(),
    fields: z.object({ project: z.string(), start: z.string() }).optional(),
    statuses: TRACKER_STATUSES.optional(),
  }),
  timeOff: z.object({ calendarId: z.string(), connected: CONNECTED.optional() }),
  team: TEAM.optional(),
  origin: z.enum(['environment', 'demo', 'made']).optional(),
  owner: z.string().optional(),
  ownerAccount: z.string().optional(),
  madeOn: z.iso.date().optional(),
  caughtUpTo: z.iso.date().optional(),
  ai: AI.optional(),
  automations: AUTOMATIONS.optional(),
  matches: z.record(z.string(), z.string().nullable()).optional(),
  ...{ problems: PROBLEMS.optional(), holidays: HOLIDAYS.optional() },
  logo: LOGO.optional(),
});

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
