// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The state of the chart's copy of the Jira projects: what a pull leaves beside the items, and what of it tells them. */
import { PULL_FAILURES } from '@vikha/domain';
import { z } from 'zod';
import { PROJECT_WAY } from '../../common/workspaceSettings.ts';
import type { PullDone, PullFound, PullKept } from '../../application/ports.ts';
import { byText } from '../../domain/days.ts';
import { parsed } from '../parse.ts';

/**
 * What the last pull left: when, each item's «updated» stamp, how much it fetched and removed, the cache schema and
 * the fields it asked for (a change of either fetches every item again); the site with what tells its projects and their
 * names when last read, and which projects were chosen, as a text; the statuses its pulls found listed; whether the last
 * pull read only a part of the projects; why the pulls since it failed; and the pull of the lasting copy the folder
 * stands at (`lasting.ts`).
 *
 * @remarks
 * What tells each project is kept in this folder alone: lost with it, it is decided again from the tasks.
 *
 * A part is a mark of its own and no kind of `failure`: the release before, which an update that does not start goes
 * back to, refuses a kind it does not know.
 */
const STATE = z.object({
  projects: z
    .object({
      site: z.string(),
      names: z.record(z.string(), z.string()),
      own: z.record(z.string(), z.string()).optional(),
      way: PROJECT_WAY.optional(),
      ways: z.record(z.string(), PROJECT_WAY).optional(),
    })
    .optional(),
  updated: z.record(z.string(), z.string()).optional(),
  statuses: z.record(z.string(), z.object({ name: z.string(), category: z.string() })).optional(),
  ...{ asOf: z.string().optional(), chosen: z.string().optional(), fields: z.string().optional() },
  ...{ fetched: z.number().int().optional(), removed: z.number().int().optional() },
  ...{ schema: z.number().int().optional(), kept: z.number().int().optional() },
  ...{ isPart: z.boolean().optional(), failure: z.enum(PULL_FAILURES).optional() },
});

/** The state of the cache. */
export type CacheState = z.infer<typeof STATE>;

/** The state this text holds, validated. */
export function stateIn(text: string): CacheState {
  return parsed(STATE, text);
}

/** The state as it is written, validated. */
export function stateChecked(state: CacheState): CacheState {
  return STATE.parse(state);
}

/**
 * What the state tells of the items, in JSON, as the copy that lasts keeps it: the same text for the same items; null
 * where no pull left any.
 *
 * @remarks
 * How the last pull went is not of it, so a pull that found everything as it was leaves the same text.
 */
export function itemsTold(state: CacheState): string | null {
  return state.updated === undefined ? null : itemsText(state);
}

/** The same text of a state that a pull left. */
export function itemsText({ updated = {}, schema, fields, projects, chosen, statuses }: CacheState): string {
  const stamps = Object.fromEntries(Object.entries(updated).sort(([one], [other]) => byText(one, other)));
  return JSON.stringify({ updated: stamps, schema, fields, projects, chosen, statuses });
}

/** How the last pull that was done went, as the state has it. */
export function doneIn({ asOf = '', isPart = false }: CacheState): PullDone {
  return { asOf, isPart };
}

/** How the last pull kept went, as the state has it. */
export function saidBy({ asOf, isPart, failure }: Omit<PullKept, 'pull'>): CacheState {
  return { asOf, isPart: isPart ? true : undefined, failure: failure ?? undefined };
}

/** The state of a folder that stands at the last pull kept. */
export function stateOf(found: PullFound): CacheState {
  return { ...stateIn(found.state), ...saidBy(found), kept: found.pull };
}

/** Whether what the state tells is of another site than this one; a state that names none is of this one. */
export function isElsewhere({ projects }: CacheState, site: string): boolean {
  return projects !== undefined && projects.site !== site;
}
