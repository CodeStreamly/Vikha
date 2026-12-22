// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team as a person may see it: who is on the plan, by the ids money is recorded under.
 *
 * @remarks
 * The names and the weekly hours go to anyone who sees the plan, which carries them; the work email only with the
 * people area, the days away only with the time off area. A day's note may say why somebody is away, so it goes only
 * to one who may edit time off and to the person themselves.
 *
 * @security one who sees the plan but not the team's cards - no email, day away or note beyond their rights leaves
 */
import type { GanttPlan, TimeOffEntry } from '@vikha/domain';
import { isReasonSeen, type Viewer } from './seen.ts';
import { byId, type Team } from './team.ts';

/** A day or days away; `note` only for one who may know why. */
type AwaySeen = Pick<TimeOffEntry, 'from' | 'to' | 'hours'> & Partial<Pick<TimeOffEntry, 'note'>>;

/** A person of the plan; `email` (null: none known) and `timeOff` only for one who may see them. */
export interface PersonSeen {
  readonly id: string;
  readonly name: string;
  readonly weekHours: number;
  readonly email?: string | null;
  readonly timeOff?: readonly AwaySeen[];
}

/** The person's days away, each with its note when the viewer may know why. */
function awaySeen(plan: GanttPlan, id: string, viewer: Viewer): AwaySeen[] {
  const isNoteSeen = isReasonSeen(viewer, id);
  return plan.timeOff
    .filter((away) => away.person === id)
    .map(({ from, to, hours, note }) => ({ from, to, hours, ...(isNoteSeen ? { note } : {}) }));
}

/** The people of the plan in its order, each as the viewer may see them. */
export function peopleSeen(plan: GanttPlan, team: Team, viewer: Viewer): PersonSeen[] {
  const { people, timeOff } = viewer.access.areas;
  const members = byId(team);
  return plan.people.map(({ id, name, norm }) => {
    const email = members.get(id)?.email ?? '';
    return {
      ...{ id, name, weekHours: norm },
      ...(people === 'none' ? {} : { email: email === '' ? null : email }),
      ...(timeOff === 'none' ? {} : { timeOff: awaySeen(plan, id, viewer) }),
    };
  });
}
