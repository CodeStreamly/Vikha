// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Reading the team: the people of the plan as last built, each as the one asking may see them. */
import { peopleSeen, type PersonSeen } from '../domain/peopleSeen.ts';
import { planSeen } from '../domain/seen.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import type { PlanService } from './refresh.ts';

/** What the team is read from: the plan as last built, and the copy with its workspace and team. */
interface PeopleSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
}

/** The people of the plan, as the one asking may see them. */
export async function readPeople({ plans, copy }: PeopleSources, asker: Asker): Promise<PersonSeen[]> {
  const viewer = await viewerOf(copy, asker);
  return peopleSeen(planSeen((await plans.last()).plan, viewer), await copy.team(), viewer);
}
