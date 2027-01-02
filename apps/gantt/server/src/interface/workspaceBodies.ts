// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A save of the workspace's settings as the window sends it (`PUT /api/workspace`), validated strictly at the
 * boundary: `{"workspace": WorkspaceChange, "why": {"comment", "summary"}}`; and a new workspace as its maker asks for it
 * (`POST /api/workspaces`).
 */
import { projectsIn, type WorkspaceWhy } from '@vikha/domain';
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
import type { SentChange } from '../domain/projectSent.ts';
import { without } from '../domain/recording.ts';

/** A setting's text: at most 500 characters, its spaces around trimmed. */
export const TEXT = z.string().trim().max(500);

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
export const SITE = TEXT.refine(
  (site) => site === '' || isPlainSite(site),
  'The address is written in full, as https://your-team.example',
).transform((site) => site.replace(/\/+$/u, ''));

/** A project's key as the tracker writes one, in capitals: a letter, then letters, digits and underscores. */
export const PROJECT_KEY = z
  .string()
  .trim()
  .max(255)
  .regex(/^[A-Za-z][A-Za-z0-9_]*$/u, "a project's key")
  .toUpperCase();

/** The projects a save chooses: every one the account may see, or at most five hundred by their keys. */
const PROJECTS = z.union([z.literal('all'), z.array(PROJECT_KEY).max(500)]);

/** The one project, or none, a page open from before `projects` sends in its place. */
const ONE_PROJECT = z.union([z.literal(''), PROJECT_KEY]);

/**
 * The tracker a save sets.
 *
 * @remarks
 * `project` sent in place of `projects` stays beside the list of it, since it may mean the choice as it is
 * ({@link SentChange}). It goes no sooner than two weeks after the release that brings `projects`.
 */
const TRACKER = z
  .object({
    site: SITE,
    email: TEXT,
    projects: PROJECTS.exactOptional(),
    project: ONE_PROJECT.exactOptional(),
    prioritiesPage: TEXT,
    fields: TRACKER_FIELDS.strict().nullable(),
    statuses: TRACKER_STATUSES.nullable(),
  })
  .strict()
  .transform(({ projects, project, ...tracker }, given) => {
    if (project === undefined && projects !== undefined) return { ...tracker, projects };
    if (project !== undefined && projects === undefined) return { ...tracker, project, projects: projectsIn(project) };
    given.addIssue({ code: 'custom', message: 'its projects, said once' });
    return z.NEVER;
  });

/** A tracker's token as it is typed; null for the one kept. */
export const TOKEN = z.string().trim().min(1).max(2000).nullable();

/**
 * What a page opened before the team's calendar was gone still says of it: taken, whatever it is, and passed over.
 *
 * @remarks
 * It goes no sooner than two weeks after the release that took the calendar away.
 */
const CALENDAR_BEFORE = { calendar: z.unknown().optional(), teamCalendar: z.unknown().optional() };

/** What of a save is not {@link CALENDAR_BEFORE}: left in, it would read as a change only who sees every project makes. */
const CALENDAR_NAMES = ['calendar', 'teamCalendar'] as const;

/** The settings a save sets. */
const CHANGE: z.ZodType<SentChange> = z
  .object({
    name: z.string().trim().min(1).max(200),
    logo: LOGO.nullable(),
    address: z.string().max(200).nullable(),
    tracker: TRACKER,
    token: TOKEN,
    timezone: ZONE,
    holidays: HOLIDAYS,
    ai: AI.nullable(),
    automations: AUTOMATIONS,
    problems: PROBLEMS,
    ...CALENDAR_BEFORE,
  })
  .strict()
  .transform((change) => without(change, CALENDAR_NAMES));

/** A save: the settings, and why. */
const SAVE = z
  .object({
    workspace: CHANGE,
    why: z.object({ comment: z.string().trim().max(2000), summary: z.string().trim().min(1).max(2000) }).strict(),
  })
  .strict();

/** The settings a save sets, and why it was made; zod's error or a SyntaxError when the body is not one. */
export function workspaceSave(text: string): readonly [SentChange, WorkspaceWhy] {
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
