// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following the plan: what happened in it since a follower's mark, read from the plan as the person may see it.
 *
 * @remarks
 * The events are read from the plan as last built, narrowed to the follower's access first, as the plan the page gets
 * is ({@link planSeen}): one without the money area hears of no payment and no procurement, one limited to some
 * projects only of theirs. A person over capacity is told only to one with the load area, by the load's rules
 * Settings keeps. Nothing is stored: a mark is all a follower keeps.
 */
import { loadRulesOf } from '@vikha/domain';
import { caughtUp, eventsAfter, type EventsMark, type EventsPage } from '../domain/eventsMark.ts';
import { planEvents, type PlanEventName } from '../domain/planEvents.ts';
import { planSeen } from '../domain/seen.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import { heldClock } from './copyParts.ts';
import type { Clock, SettingsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';
import type { CopyWorkspace } from './workspace.ts';

/** What a follower asks with: whom it reads for and the most events it takes at once (none: no limit). */
interface EventsAsk extends Asker {
  readonly most: number | undefined;
}

/** What the events are read from: the plan as last built, the copy that knows who asks, the team's day, and the shared settings. */
interface EventSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
  readonly clock: Clock;
  readonly settings: Pick<SettingsStore, 'read'>;
}

/** The kinds of event each area must be seen to hear, beyond what the plan narrowed to the access holds. */
const AREA_OF: Partial<Readonly<Record<PlanEventName, 'load'>>> = { 'person.over_capacity': 'load' };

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
    const viewer = await viewerOf(this.#sources.copy, ask);
    const today = this.#sources.clock.today();
    const load = loadRulesOf((await this.#sources.settings.read())?.settings ?? null);
    const area = AREA_OF[name];
    const isHeard = area === undefined || ask.access.areas[area] !== 'none';
    const events = isHeard ? planEvents(planSeen(plan, viewer), name, { today, load }) : [];
    if (mark === null) return { events: [], mark: caughtUp(events, today), hasMore: false };
    return eventsAfter(events, mark, { today, most: ask.most });
  }
}

/**
 * The plan's events over whichever workspace the copy holds at each read, so a demo made or a workspace deleted is
 * followed at once; the load's rules from these settings.
 */
export function planEventsOver(copy: CopyWorkspace, settings: Pick<SettingsStore, 'read'>): PlanEventsService {
  const plans = { last: () => copy.parts().plans.last() };
  return new PlanEventsService({ plans, copy, clock: heldClock(copy), settings });
}
