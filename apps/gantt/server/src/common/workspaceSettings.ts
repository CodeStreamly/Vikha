// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as zod reads them, the same where the page sends them (`interface/workspaceBodies.ts`)
 * and where the database keeps them (`infrastructure/database/workspaces.ts`): the tracker's fields and statuses,
 * the icon, the AI, the automations, the public holidays and where problems go.
 *
 * @remarks
 * It imports nothing of the server or the shared domain, as everything in `common/`; where a reading becomes a
 * workspace's setting the compiler holds it to the shared domain's type.
 */
import { z } from 'zod';

/** Every status the chart knows, as the shared domain's `TaskStatus` lists them. */
export const TASK_STATUSES = ['To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled'] as const;

/** The tracker's fields the chart reads, by the tracker's ids. */
export const TRACKER_FIELDS = z.object({ project: z.string().min(1).max(200), start: z.string().min(1).max(200) });

/** The tracker's projects the workspace reads, as they are kept: every one, or a list of keys. */
export const TRACKER_PROJECTS = z.union([z.literal('all'), z.array(z.string())]);

/** A project of the tracker itself. */
const BY_OWN = z.object({ by: z.literal('own') });

/** What one of the tracker's fields names. */
const BY_FIELD = z.object({ by: z.literal('field'), field: z.string() });

/** What a project is, as it is kept: a project of the tracker itself, or what one of its fields names. */
export const PROJECT_WAY = z.discriminatedUnion('by', [BY_OWN, BY_FIELD]);

/** What the workspace's settings say a project is, as they are kept: the same, or by a field where tasks carry it. */
export const KEPT_WAY = z.discriminatedUnion('by', [
  BY_OWN,
  BY_FIELD,
  z.object({ by: z.literal('carried'), field: z.string() }),
]);

/** The tracker's status names as the chart's. */
export const TRACKER_STATUSES = z.record(z.string().min(1).max(200), z.enum(TASK_STATUSES));

/** The AI's settings. */
export const AI = z
  .object({
    on: z.boolean(),
    provider: z.literal('anthropic'),
    model: z.enum(['fable', 'opus', 'sonnet', 'haiku']).exactOptional(),
    effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).exactOptional(),
    guide: z.string().max(20_000).exactOptional(),
    meetings: z.boolean().exactOptional(),
    sessions: z.enum(['team', 'own']).exactOptional(),
  })
  .strict();

/** A text that may be absent, as null. */
const NAMED = z.string().min(1).max(200).nullable();

/** One automation. */
const AUTOMATION = z
  .object({
    id: NAMED,
    template: NAMED,
    on: z.boolean(),
    trigger: z.enum(['weekly', 'daily', 'problem']),
    kind: NAMED,
    project: NAMED,
    action: z.enum(['draftReport', 'digest', 'remind', 'task']),
    channel: z.enum(['inapp', 'mail', 'slack']),
  })
  .strict();

/** The automations, at most a hundred. */
export const AUTOMATIONS = z.array(AUTOMATION).max(100);

/** The countries whose public holidays Vikha knows, as the shared domain's `HOLIDAY_COUNTRIES` lists them, or none. */
export const COUNTRIES = ['UA', 'PL', 'DE', 'GB', 'US', 'none'] as const;

/** A day of public holidays: before 2100, since Easter is counted up to 2099. */
const HOLIDAY = z.iso.date().refine((date) => date < '2100-01-01', 'a day before 2100');

/** The workspace's country, the listed days it works on and the days off it adds, a few hundred of each at most. */
export const HOLIDAYS = z
  .object({
    country: z.enum(COUNTRIES),
    off: z.array(HOLIDAY).max(400),
    own: z.array(z.object({ date: HOLIDAY, name: z.string().trim().min(1).max(200) }).strict()).max(400),
  })
  .strict();

/** Whether a team's form is a web address on https with no login in it. */
function isFormAddress(link: string): boolean {
  const url = URL.parse(link);
  return url?.protocol === 'https:' && url.username + url.password === '';
}

/** The longest icon, as its address is written: a square of 512 pixels a side, the largest the page cuts, kept with no loss. */
export const MAX_ICON = 1_400_000;

/** How each picture the page cuts begins, by its type: its first bytes, in base64. */
const ICON = /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|webp;base64,UklGR)[A-Za-z0-9+/]*={0,2}$/u;

/** The workspace's icon: a PNG, JPEG or WebP picture as its `data:` address, by its type and its first bytes alike. */
export const LOGO = z.string().max(MAX_ICON).regex(ICON, 'a PNG, JPEG or WebP picture');

/** Where a person's problems go: Vikha's developers on GitHub, the team's https form, the admin's e-mail, or nowhere. */
export const PROBLEMS = z.discriminatedUnion('to', [
  z.object({ to: z.literal('github') }).strict(),
  z
    .object({ to: z.literal('link'), link: z.string().trim().max(2000).refine(isFormAddress, 'an https address') })
    .strict(),
  z.object({ to: z.literal('email'), email: z.email().max(320) }).strict(),
  z.object({ to: z.literal('off') }).strict(),
]);
