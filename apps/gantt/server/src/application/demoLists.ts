// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the invented studio adds to the statuses, types and priorities its workspace starts with, and the priorities its
 * own project works with, each through the use case the page or an agent calls, as the example's own.
 */
import type { PrioritiesHeld } from '../domain/changingPriorities.ts';
import type { GivenTo } from '../domain/givingPriorities.ts';
import { givingSaid } from '../domain/givingSaid.ts';
import { OWNERS_RIGHTS } from '../domain/rights.ts';
import type { DemoContent, WorkStore } from './ports.ts';
import { changePriorities, givePriorities } from './priorities.ts';
import type { PlanService } from './refresh.ts';
import { changeWork, type WorkChanger } from './work.ts';

/** What the lists are kept in, and the plan, whose tasks stand in them. */
interface ListingParts {
  readonly work: WorkStore;
  readonly plans: PlanService;
}

/** Add the demo's own to its workspace's lists, and give its projects their priorities, once those are made. */
export async function listDemo(
  { work, plans: plan }: ListingParts,
  content: DemoContent,
  why: Omit<WorkChanger, 'rights' | 'isExample'>,
): Promise<void> {
  const [sources, changer] = [
    { work, plan },
    { ...why, rights: OWNERS_RIGHTS, isExample: true },
  ];
  for (const added of content.work) await changeWork(sources, added, changer);
  for (const added of content.priorities) await changePriorities(sources, added, changer);
  const { projects } = (await plan.last()).plan;
  const given = content.chosen.flatMap(({ project: called, said }) =>
    projects
      .filter(({ name }) => name === called)
      .map(({ id }) => ({ project: id, asked: (held: PrioritiesHeld, to: GivenTo) => givingSaid(held, to, said) })),
  );
  for (const giving of given) await givePriorities(sources, giving, changer);
}
