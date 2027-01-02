// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of links between tasks and of the plan they are read in: each fresh, overridden only in what a test asserts.
 *
 * @remarks
 * The defaults are pinned by `linkFactories.test.ts`.
 */
import { linksIn, type LinkedItem, type PlanLinks } from '../src/planLinks.ts';
import type { TaskLink } from '../src/links.ts';
import { makeWork } from './plans.ts';

/** The first task waits for the end of the second, as Dana said on 1 Dec 2026. */
export function makeLink(over: Partial<TaskLink> = {}): TaskLink {
  return { id: 'L-1', kind: 'startAfterEnd', from: 'AC-1', to: 'AC-2', by: 'dana', at: '2026-12-01T09:00', ...over };
}

/** Links told in short, each by the task its kind is said of, the kind and the other task, called `L-1`, `L-2` and so on. */
export function makeLinks(...told: readonly (readonly [from: string, kind: string, to: string])[]): TaskLink[] {
  return told.map(([from, kind, to], at) => makeLink({ id: `L-${String(at + 1)}`, from, kind, to }));
}

/** Tasks nobody has begun, one of each of these keys, in this order. */
export function makeWaiting(...keys: readonly string[]): LinkedItem[] {
  return keys.map((key) => makeWork({ key, status: 'To Do', cat: 'todo' }));
}

/** These links read among these tasks. */
export function makeRead(items: readonly LinkedItem[], ...links: readonly TaskLink[]): PlanLinks {
  return linksIn({ items, links });
}
