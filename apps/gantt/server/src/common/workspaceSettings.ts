// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as zod reads them, the same where the page sends them (`interface/workspaceBodies.ts`)
 * and where the database keeps them (`infrastructure/database/workspaces.ts`): the tracker's fields and statuses,
 * the AI and the automations.
 *
 * @remarks
 * It imports nothing of the server or the shared domain, as everything in `common/`; where a reading becomes a
 * workspace's setting the compiler holds it to the shared domain's type.
 */
import { z } from 'zod';

/** Every status the chart knows, as the shared domain's `TaskStatus` lists them. */
const TASK_STATUSES = ['To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled'] as const;

/** The tracker's fields the chart reads, by the tracker's ids. */
export const TRACKER_FIELDS = z.object({ project: z.string().min(1).max(200), start: z.string().min(1).max(200) });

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
