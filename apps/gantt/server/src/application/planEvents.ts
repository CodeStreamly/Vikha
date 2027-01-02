// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following the plan: what happened in it since a follower's mark, read from the plan as the person may see it.
 *
 * @remarks
 * The events are read from the plan as last built, narrowed to the follower's rights first, as the plan the page gets
 * is ({@link planSeen}): one to whom the payments of a project are closed hears of none, one limited to some projects
 * only of theirs. A person over capacity is told only to one with that person's load, by the load's rules Settings
 * keeps. Nothing is stored: a mark is all a follower keeps.
 *
 * @security whoever follows the plan - told only of what the plan narrowed to them holds, and of a load only when it is
 * open to them
 */
import { loadRulesOf } from '@vikha/domain';
import { caughtUp, eventsAfter, type EventsMark, type EventsPage } from '../domain/eventsMark.ts';
import { planEvents, type PlanEvent, type PlanEventName } from '../domain/planEvents.ts';
import type { Rights } from '../domain/rights.ts';
import { planSeen } from '../domain/seen.ts';
import { isLoadSeen } from '../domain/seenHours.ts';
import { viewerOf, type AuthoredCopy, type ReadingAsker } from './author.ts';
import { planToRead } from './planAsked.ts';
import { heldParts } from './copyParts.ts';
import type { Clock, SettingsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';
import type { CopyWorkspace } from './workspace.ts';

/** What a follower asks with: whom it reads for and the most events it takes at once (none: no limit). */
export interface EventsAsk extends ReadingAsker {
  readonly most: number | undefined;
}

/** What the events are read from: the plan as last built, the copy that knows who asks, the team's day, and the shared settings. */
interface EventSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
  readonly clock: Clock;
  readonly settings: Pick<SettingsStore, 'read'>;
}

/** Whether the event tells nobody's load, or that of a person whose load is open to one with these rights. */
function isHeard(name: PlanEventName, event: PlanEvent, rights: Rights): boolean {
  if (name !== 'person.over_capacity') return true;
  const { person } = event.data;
  return typeof person === 'string' && isLoadSeen(rights, person);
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
    const { built, asker } = await planToRead(this.#sources.plans, ask);
    const [{ plan }, viewer] = [built, await viewerOf(this.#sources.copy, asker)];
    const today = this.#sources.clock.today();
    const load = loadRulesOf((await this.#sources.settings.read())?.settings ?? null);
    const events = planEvents(planSeen(plan, viewer), name, { today, load }).filter((event) =>
      isHeard(name, event, viewer.rights),
    );
    if (mark === null) return { events: [], mark: caughtUp(events, today), hasMore: false };
    return eventsAfter(events, mark, { today, most: ask.most });
  }
}

/**
 * The plan's events over whichever workspace the copy holds at each read, so a demo made or a workspace deleted is
 * followed at once; the load's rules from these settings.
 */
export function planEventsOver(copy: CopyWorkspace, settings: Pick<SettingsStore, 'read'>): PlanEventsService {
  const { plans, clock } = heldParts(copy);
  return new PlanEventsService({ plans, copy, clock, settings });
}
