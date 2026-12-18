// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following the plan: what happened in it since a follower's mark, read from the plan as the person may see it.
 *
 * @remarks
 * The events are read from the plan as last built, narrowed to the follower's access first, as the plan the page gets
 * is ({@link planSeen}): one without the money area hears of no payment and no procurement, one limited to some
 * projects only of theirs. Nothing is stored: a mark is all a follower keeps.
 */
import type { Access } from '@vikha/domain';
import { caughtUp, eventsAfter, type EventsMark, type EventsPage } from '../domain/eventsMark.ts';
import { planEvents, type PlanEventName } from '../domain/planEvents.ts';
import { planSeen } from '../domain/seen.ts';
import type { Clock } from './ports.ts';
import type { PlanService } from './refresh.ts';
import type { CopyWorkspace } from './workspace.ts';

/** What a follower asks with: the access it reads with and the most events it takes at once (none: no limit). */
interface EventsAsk {
  readonly access: Access;
  readonly most: number | undefined;
}

/** What the events are read from: the plan as last built, and the team's day. */
interface EventSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly clock: Clock;
}

/** The plan's events for those who follow it. */
export class PlanEventsService {
  readonly #sources: EventSources;

  /** Events over these sources; nothing is read yet. */
  constructor(sources: EventSources) {
    this.#sources = sources;
  }

  /**
   * The events of this kind new to one at this mark, and where they stand after them.
   *
   * @remarks
   * Without a mark the follower starts now: it is told nothing and gets the mark of one who heard everything so far.
   */
  async since(name: PlanEventName, mark: EventsMark | null, ask: EventsAsk): Promise<EventsPage> {
    const { plan } = await this.#sources.plans.last();
    const today = this.#sources.clock.today();
    const events = planEvents(planSeen(plan, ask.access), name, today);
    if (mark === null) return { events: [], mark: caughtUp(events, today), hasMore: false };
    return eventsAfter(events, mark, { today, most: ask.most });
  }
}

/**
 * The plan's events over whichever workspace the copy holds at each read, so a demo made or a workspace deleted is
 * followed at once.
 */
export function planEventsOver(copy: CopyWorkspace): PlanEventsService {
  return new PlanEventsService({ plans: { last: () => copy.parts().plans.last() }, clock: copy.clock() });
}
