// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who makes a change of the lists the workspace's tasks stand in, as the histories of the lists and of the tasks keep it. */
import type { PriorityAsked, PriorityGiving, WorkAsked } from '@vikha/domain';
import { authorOf, personOf } from '../application/author.ts';
import { heldClock } from '../application/copyParts.ts';
import type { WorkChanger } from '../application/work.ts';
import { reasonProblem, RefusedError } from '../domain/recording.ts';
import type { Services } from './services.ts';

/** The person of the plan a change names, why it is made and which it is; whether it needs no reason beside itself. */
export interface ListSigning {
  readonly by: string;
  readonly comment: string;
  readonly action: (WorkAsked | PriorityAsked | PriorityGiving)['action'];
  readonly isSelfTold?: boolean;
}

/**
 * The person of the plan a change is made by when nobody is known to ask: the copy's owner, else the one it names.
 *
 * @throws RefusedError when that is nobody of the plan, or the reason it needs is missing.
 */
async function namedBy(services: Services, { by: named, comment, action, isSelfTold }: ListSigning): Promise<string> {
  const by = await authorOf(services.workspace, null, named);
  const people = new Set((await services.plan.last()).plan.people.map(({ id }) => id));
  const problem = reasonProblem({ action, by, comment }, people, isSelfTold);
  if (problem !== null) throw new RefusedError(problem);
  return by;
}

/**
 * Who makes the change and why: this person by their email, moving tasks as the person of the plan they are; with nobody
 * known (null: a copy without sign-in, the workspace's key) the person of the plan it names.
 *
 * @throws RefusedError when nobody is known and it names nobody of the plan.
 */
export async function changedBy(
  services: Services,
  person: { readonly email: string } | null,
  asked: ListSigning,
): Promise<Omit<WorkChanger, 'rights'>> {
  const { workspace } = services;
  const by = person?.email ?? (await namedBy(services, asked));
  const mover = person === null ? by : await personOf(workspace, by);
  return { by, comment: asked.comment, moving: { by: mover, at: heldClock(workspace).minute() } };
}
