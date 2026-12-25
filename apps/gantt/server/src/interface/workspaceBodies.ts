// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the workspace's settings as the window sends it (`PUT /api/workspace`), validated strictly at the
 * boundary: `{"workspace": WorkspaceChange, "why": {"comment", "summary"}}`; and a new workspace as its maker asks for it
 * (`POST /api/workspaces`).
 */
import type { WorkspaceChange, WorkspaceWhy } from '@vikha/domain';
import { z } from 'zod';
import {
  AI,
  AUTOMATIONS,
  HOLIDAYS,
  LOGO,
  PROBLEMS,
  TRACKER_FIELDS,
  TRACKER_STATUSES,
} from '../common/workspaceSettings.ts';
import { FACE } from './profileBodies.ts';

/** A setting's text: at most 500 characters, its spaces around trimmed. */
const TEXT = z.string().trim().max(500);

/** A time zone the copy can count days in, by its IANA name; the clock's own refusal when it is none. */
export const ZONE = z
  .string()
  .min(1)
  .max(100)
  .superRefine((zone, context) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(0);
    } catch (error: unknown) {
      context.addIssue({ code: 'custom', message: String(error) });
    }
  });

/** Whether a tracker's address is a plain web address: https, no login, query or fragment in it. */
function isPlainSite(site: string): boolean {
  const url = URL.parse(site);
  return url?.protocol === 'https:' && url.username + url.password + url.search + url.hash === '';
}

/** A tracker's address: none yet, or a plain web address, its trailing slashes dropped. */
const SITE = TEXT.refine((site) => site === '' || isPlainSite(site), 'a plain web address').transform((site) =>
  site.replace(/\/+$/u, ''),
);

/** The team's calendar as a save asks for it: one an account offers, `off`, or nothing said of it. */
const CALENDAR = z
  .union([z.literal('off'), z.object({ account: TEXT, id: TEXT, again: z.boolean() }).strict()])
  .nullable()
  .default(null);

/** The settings a save sets. */
const CHANGE: z.ZodType<WorkspaceChange> = z
  .object({
    name: z.string().trim().min(1).max(200),
    logo: LOGO.nullable(),
    address: z.string().max(200).nullable(),
    tracker: z
      .object({
        site: SITE,
        email: TEXT,
        project: TEXT,
        prioritiesPage: TEXT,
        fields: TRACKER_FIELDS.strict().nullable(),
        statuses: TRACKER_STATUSES.nullable(),
      })
      .strict(),
    token: z.string().trim().min(1).max(2000).nullable(),
    calendar: TEXT,
    teamCalendar: CALENDAR,
    timezone: ZONE,
    holidays: HOLIDAYS,
    ai: AI.nullable(),
    automations: AUTOMATIONS,
    problems: PROBLEMS,
  })
  .strict();

/** A save: the settings, and why. */
const SAVE = z
  .object({
    workspace: CHANGE,
    why: z.object({ comment: z.string().trim().max(2000), summary: z.string().trim().min(1).max(2000) }).strict(),
  })
  .strict();

/** The settings a save sets, and why it was made; zod's error or a SyntaxError when the body is not one. */
export function workspaceSave(text: string): readonly [WorkspaceChange, WorkspaceWhy] {
  const value: unknown = JSON.parse(text);
  const sent = SAVE.parse(value);
  return [sent.workspace, sent.why];
}

/** What an add sends: the new workspace's name, its address when the person chose one, what it starts from, and how they are seen in it. */
const ADD = z
  .object({
    name: z.string().min(1).max(200),
    address: z.string().nullable().default(null),
    start: z.enum(['example', 'empty']).default('empty'),
    person: FACE.nullable().default(null),
  })
  .strict();

/** The workspace an add asks for, and how its maker is seen in it; zod's error or a SyntaxError when the body is not one. */
export function workspaceAdd(text: string): z.infer<typeof ADD> {
  return ADD.parse(JSON.parse(text));
}
