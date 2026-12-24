// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping time off: a person asks for their own, one who may edit time off enters it for anybody and decides on what
 * waits (`domain/keepingTimeOff.ts`).
 *
 * @remarks
 * It is judged on the plan as the one asking sees it: time off of a person that plan does not name, or not shown to
 * them, is not found.
 */
import type { AccessRole, KeptTimeOff, TimeOffChange } from '@vikha/domain';
import { movedTimeOff, type MovedTimeOff, type TimeOffSent } from '../domain/keepingTimeOff.ts';
import { planSeen } from '../domain/seen.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import { heldClock, type PartsHolder } from './copyParts.ts';
import { NotFoundError } from './money.ts';
import type { Clock, TimeOffStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What time off is kept with: the plan as last built, the copy that knows who asks, the clock and the store. */
export interface TimeOffSources {
  readonly plans: Pick<PlanService, 'last'>;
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

/** Who asks, their role in the workspace, and what they do. */
interface TimeOffBy {
  readonly asker: Asker;
  readonly role: AccessRole;
  readonly change: TimeOffChange;
}

/** The time off of whichever workspace the copy holds at each call. */
export function heldTimeOff(copy: PartsHolder): TimeOffStore {
  return {
    all: () => copy.parts().timeOff.all(),
    add: (begun) => copy.parts().timeOff.add(begun),
    move: (opened, move) => copy.parts().timeOff.move(opened, move),
  };
}

/** The sources of one workspace's time off, over whichever workspace the copy holds at each. */
export function timeOffSources(of: {
  readonly plan: PlanService;
  readonly workspace: AuthoredCopy & PartsHolder;
  readonly timeOff: TimeOffStore;
}): TimeOffSources {
  return { plans: of.plan, copy: of.workspace, clock: heldClock(of.workspace), timeOff: of.timeOff };
}

/**
 * Keep what this change makes of the time off; returns it with its whole history.
 *
 * @throws NotFoundError for time off or a person the one asking does not see; ConflictError when it changed since it
 * was opened; DecisionRefusedError or RefusedError as `movedTimeOff`.
 */
export async function keepTimeOff(
  sources: TimeOffSources,
  { id, seen, off }: TimeOffAsked,
  { asker, role, change }: TimeOffBy,
): Promise<KeptTimeOff> {
  const { plan } = await sources.plans.last();
  const shown = planSeen(plan, await viewerOf(sources.copy, asker));
  const people = new Set(plan.people.map((person) => person.id));
  const making = { change, access: asker.access, role, people, at: sources.clock.minute() };
  const moved = (held: KeptTimeOff | null): MovedTimeOff => movedTimeOff(held, off, making);
  if (id === null) {
    if (!shown.people.some((person) => person.id === off.person)) throw new NotFoundError(off.person);
    return sources.timeOff.add(moved(null));
  }
  if (!shown.timeOff.some((away) => away.id === id)) throw new NotFoundError(id);
  return sources.timeOff.move({ id, seen }, moved);
}
