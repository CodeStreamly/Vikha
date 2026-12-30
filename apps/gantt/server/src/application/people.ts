// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Reading the team: the people of the plan as last built, each as the one asking may see them. */
import { loadRulesOf } from '@vikha/domain';
import { peopleSeen, type PersonSeen } from '../domain/peopleSeen.ts';
import { peopleReached, planSeen } from '../domain/seen.ts';
import { viewerOf, type Asker } from './author.ts';
import type { ReadingSources } from './planReading.ts';

/** What the team is read from: the plan as last built, the copy with its workspace and team, the shared settings. */
type PeopleSources = Pick<ReadingSources, 'plans' | 'copy' | 'settings'>;

/** The people of the plan, as the one asking may see them. */
export async function readPeople({ plans, copy, settings }: PeopleSources, asker: Asker): Promise<PersonSeen[]> {
  const viewer = await viewerOf(copy, asker);
  const { hoursMonth } = loadRulesOf((await settings.read())?.settings ?? null);
  const { plan } = await plans.last();
  const reached = new Set(peopleReached(plan, viewer).map(({ id }) => id));
  return peopleSeen(planSeen(plan, viewer), { team: await copy.team(), hoursMonth, reached }, viewer.rights);
}
