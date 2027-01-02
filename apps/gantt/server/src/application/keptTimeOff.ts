// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping time off: a person asks for their own, one who may edit time off enters it for anybody and decides on what
 * waits (`domain/keepingTimeOff.ts`).
 *
 * @remarks
 * It is judged on the plan as the one asking sees it: time off of a person whose records they are not sent, or
 * not shown to them, is not found.
 *
 * @security whoever asks for or decides on time off - a person they do not reach, and time off they are not sent, is
 * not found
 */
import type { GanttPlan, KeptTimeOff, TimeOffChange, TimeOffEntry } from '@vikha/domain';
import { movedTimeOff, type MovedTimeOff, type TimeOffSent } from '../domain/keepingTimeOff.ts';
import { isPersonReached, planSeen } from '../domain/seen.ts';
import { timeOffAnswered } from '../domain/seenTimeOff.ts';
import { viewerOf, type AuthoredCopy, type Saver, type SavingAsker } from './author.ts';
import { NotFoundError } from './money.ts';
import { planToSave } from './planAsked.ts';
import type { Clock, TimeOffStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What time off is kept with: the plan as last built, the copy that knows who asks, the clock and the store. */
export interface TimeOffSources {
  readonly plans: Pick<PlanService, 'last' | 'timeOffKept'>;
  readonly copy: AuthoredCopy;
  readonly clock: Pick<Clock, 'minute'>;
  readonly timeOff: TimeOffStore;
}

/** Time off as the page sends it: its id (null: it begins), the length of the history it was opened with, its fields. */
export interface TimeOffAsked {
  readonly id: string | null;
  readonly seen: number;
  readonly off: TimeOffSent;
}

/** Who asks, and what they do. */
interface TimeOffBy {
  readonly asker: SavingAsker;
  readonly change: TimeOffChange;
}

/**
 * Keep what this change makes of the time off; returns it as far as the one asking may see it, and the team's calendar
 * follows.
 *
 * @throws NotFoundError for time off or a person the one asking does not see; ConflictError when it changed since it
 * was opened; DecisionRefusedError or RefusedError as `movedTimeOff`.
 */
export async function keepTimeOff(sources: TimeOffSources, asked: TimeOffAsked, by: TimeOffBy): Promise<TimeOffEntry> {
  const { kept, rights } = await changed(sources, asked, by);
  void sources.plans.timeOffKept();
  return timeOffAnswered(kept, rights);
}

/** The version the time off is at now: for one who is told none, so opened it on none. */
function versionOf({ timeOff }: GanttPlan, id: string): number {
  return timeOff.find((away) => away.id === id)?.log?.length ?? 0;
}

/** What a change left in the store, and the rights it was judged by. */
interface Changed extends Pick<Saver, 'rights'> {
  readonly kept: KeptTimeOff;
}

/** Keep the change in the store. */
async function changed(
  sources: TimeOffSources,
  { id, seen, off }: TimeOffAsked,
  { asker, change }: TimeOffBy,
): Promise<Changed> {
  const { built, saver } = await planToSave(sources.plans, asker);
  const { plan } = built;
  const { rights } = saver;
  const viewer = await viewerOf(sources.copy, saver);
  const people = new Set(plan.people.map((person) => person.id));
  const making = { change, rights, people, at: sources.clock.minute() };
  const moved = (held: KeptTimeOff | null): MovedTimeOff => movedTimeOff(held, off, making);
  if (id === null) {
    if (!isPersonReached(plan, viewer, off.person)) throw new NotFoundError(off.person);
    return { kept: await sources.timeOff.add(moved(null)), rights };
  }
  const told = planSeen(plan, viewer).timeOff.find((away) => away.id === id);
  if (told === undefined) throw new NotFoundError(id);
  const opened = { id, seen: told.log === undefined ? versionOf(plan, id) : seen };
  return { kept: await sources.timeOff.move(opened, moved), rights };
}
