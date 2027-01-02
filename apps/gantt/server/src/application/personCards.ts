// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping a person's card: changed by one who may change that person's, over the version they opened
 * (`domain/keepingCards.ts`).
 *
 * @remarks
 * It is judged on the plan as the one asking sees it: a person whose records they are not sent is not found. What comes back is
 * the person as the one asking sees them, since the page puts them in place of its own.
 *
 * @security a card's save - a person not sent to the one asking is not found, and each part changes only as far as a
 * role of theirs reaches
 */
import type { CardChange, GanttPerson } from '@vikha/domain';
import { changedCard, withCard, type CardChanging, type CardSent, type PartOpen } from '../domain/keepingCards.ts';
import { LackingRightError, OF_PEOPLE } from '../domain/needs.ts';
import { peopleReached } from '../domain/seen.ts';
import type { Rights } from '../domain/rights.ts';
import { isAgreementTold, isCardSeen, withCardSeen } from '../domain/seenCards.ts';
import { viewerOf, type AuthoredCopy, type SavingAsker } from './author.ts';
import { NotFoundError } from './money.ts';
import { planToSave } from './planAsked.ts';
import type { CardsStore, Clock } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What cards are kept with: the plan as last built, the copy that knows who asks, the clock and the store. */
export interface CardSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
  readonly clock: Pick<Clock, 'minute'>;
  readonly cards: CardsStore;
}

/** A card as the page sends it: whose, the length of the history it was opened with, and what it says. */
export interface CardAsked {
  readonly person: string;
  readonly seen: number;
  readonly card: CardSent;
}

/** What the agreement and the rest of this person's card are to somebody. */
function partsOpen(rights: Rights, id: string): Pick<CardChanging, 'contacts' | 'agreement'> {
  const openTo = (kind: 'people' | 'contracts', isTold: boolean): PartOpen => {
    if (rights.mayByRole(kind, 'change', id)) return 'change';
    return isTold ? 'see' : 'closed';
  };
  return {
    contacts: openTo('people', isCardSeen(rights, id)),
    agreement: openTo('contracts', isAgreementTold(rights, id)),
  };
}

/**
 * Keep what this change makes of the person's card; returns the person as the one asking sees them.
 *
 * @throws NotFoundError for a person the one asking does not see; ConflictError when the card changed since it was
 * opened; LackingRightError for a card they are not sent, whose version they cannot know; what `changedCard` throws.
 */
export async function keepCard(
  { plans, copy, clock, cards }: CardSources,
  { person: id, seen, card }: CardAsked,
  { asker, change }: { readonly asker: SavingAsker; readonly change: CardChange },
): Promise<GanttPerson> {
  const { built, saver } = await planToSave(plans, asker);
  const { plan } = built;
  const viewer = await viewerOf(copy, saver);
  const person = peopleReached(plan, viewer).find((one) => one.id === id);
  if (person === undefined) throw new NotFoundError(id);
  const { rights } = viewer;
  if (!isCardSeen(rights, id)) throw new LackingRightError(OF_PEOPLE.seen);
  const people = new Set(plan.people.map((one) => one.id));
  const canSetLeave = rights.mayByRole('timeOff', 'decide', id);
  const changing = { change, people, ...partsOpen(rights, id), canSetLeave, at: clock.minute() };
  const kept = await cards.change({ id, seen }, (held) => changedCard(held, card, changing));
  return withCardSeen(withCard(person, kept), rights);
}
