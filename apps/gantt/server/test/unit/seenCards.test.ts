// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose card a person sees, and how much of it (#12): the contacts with the people area, the agreement with the money
 * area too or on one's own card, nothing without the people area.
 *
 * @remarks
 * Dana (`dev-1`) has a card changed twice: its role by Pat (`pm-1`), then its terms by Lee (`dev-9`).
 */
import assert from 'node:assert/strict';
import { authorsIn, type AccessLevel, type GanttPerson, type GanttPlan, type PersonCard } from '@vikha/domain';
import { test } from 'vitest';
import { withCard } from '../../src/domain/keepingCards.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { withCardSeen } from '../../src/domain/seenCards.ts';
import { makeCardChange, makeCardSent, makeCardStep, makeCountry, makeKeptCard, makeWeek } from '../cards.ts';
import { makeEmptyPlan, makePeopleAway, makeViewer } from '../planning.ts';
import { rightsTo } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** The change of the terms, by Lee, with a reason. */
const RAISED = makeCardStep({ by: 'dev-9', comment: 'A raise', before: { terms: '' } });

/** The weeks, the countries and the leave set for Dana. */
const SET = { weeks: [makeWeek()], countries: [makeCountry()], leave: { days: 24 } };

/** Dana's card as kept, with a working week, a country and days of leave. */
const KEPT = makeKeptCard({ log: [makeCardStep(), RAISED], ...SET });

/** The plan with Dana, Pat and Lee, Dana with her card. */
function makeCardedPlan(): GanttPlan {
  const { people } = makePeopleAway(['dev-1', 'pm-1', 'dev-9']);
  return makeEmptyPlan({ people: people.map((one) => (one.id === 'dev-1' ? withCard(one, KEPT) : one)) });
}

/** A member with these looks at the people and the money. */
function makeLooking(people: AccessLevel, money: AccessLevel, projects: Access['projects'] = 'all'): Access {
  return { projects, areas: { ...ROLE_TEMPLATES.member.areas, people, money } };
}

/** Dana as one with this access sees them, being this person. */
function danaSeenBy(access: Access, person: string | null): GanttPerson | undefined {
  const { people } = planSeen(makeCardedPlan(), makeViewer(access, person));
  return people.find(({ id }) => id === 'dev-1');
}

/** Dana's card as one with this access sees it, being this person. */
function cardSeenBy(access: Access, person: string | null): PersonCard | undefined {
  return danaSeenBy(access, person)?.card;
}

test('AC2: one who sees people and money, and the person themself, are sent the whole card', () => {
  const seen = [
    cardSeenBy(makeLooking('view', 'view'), null),
    cardSeenBy(makeLooking('view', 'none'), 'dev-1'),
    cardSeenBy(makeLooking('none', 'none'), 'dev-1'),
  ];
  const whole = makeCardedPlan().people[0]?.card;
  assert.equal(whole?.terms, 'By the hour');
  assert.deepEqual(seen, [whole, whole, whole]);
});

test('AC1 AC2: a colleague is sent the contacts, and of a change of the agreement only who and when', () => {
  const { at, by } = RAISED;
  const told = { ...makeCardChange({ by, summary: 'Card changed' }), at, money: false };
  const open = { ...makeCardChange(), at, money: false };
  assert.deepEqual(cardSeenBy(makeLooking('view', 'none'), 'pm-1'), { ...makeCardSent(), log: [open, told] });
});

test('AC2: without the people area no card is sent, whatever is seen of the money', () => {
  assert.deepEqual(
    [cardSeenBy(makeLooking('none', 'edit'), null), cardSeenBy(ROLE_TEMPLATES.client, null)],
    [undefined, undefined],
  );
});

test('AC2: the agreement is for one who sees both people and money, and for the person themself', () => {
  const seenBy = (access: Access, person: string | null): boolean => cardSeenBy(access, person)?.contract !== undefined;
  assert.deepEqual(
    [
      seenBy(makeLooking('view', 'view'), 'pm-1'),
      seenBy(makeLooking('none', 'edit'), 'pm-1'),
      seenBy(makeLooking('edit', 'none'), 'pm-1'),
      seenBy(makeLooking('none', 'none'), 'dev-1'),
    ],
    [true, false, false, true],
  );
});

test('AC1: one limited to a project is told the names of who changed the card they see, and nobody else', () => {
  const named = (access: Access, person: string): string[] =>
    planSeen(makeCardedPlan(), makeViewer(access, person)).people.map(({ id }) => id);
  assert.deepEqual(
    [named(makeLooking('none', 'none', ['site']), 'dev-1'), named(makeLooking('view', 'none', ['site']), 'pm-1')],
    [['dev-1', 'pm-1', 'dev-9'], ['pm-1']],
  );
});

test('who changed a card is named only where that card is seen; a person with no card names nobody', () => {
  const plan = makeCardedPlan();
  const authors = (access: Access, person: string | null): (string | null)[] => [
    ...authorsIn({ ...plan, people: plan.people.map((one) => withCardSeen(one, rightsTo(access, person))) }),
  ];
  assert.deepEqual(
    [
      authors(makeLooking('view', 'none'), null),
      authors(makeLooking('none', 'none'), 'dev-1'),
      authors(makeLooking('none', 'none'), 'pm-1'),
    ],
    [['pm-1', 'dev-9'], ['pm-1', 'dev-9'], []],
  );
});

test('#424 AC2, #425: the weeks and the countries of somebody go to whoever sees people or the load, and to the person, never to a client', () => {
  const [noLoad, member] = [{ ...ROLE_TEMPLATES.member.areas, load: 'none' } as const, ROLE_TEMPLATES.member];
  const days = [
    danaSeenBy(member, null),
    danaSeenBy(ROLE_TEMPLATES.finance, null),
    danaSeenBy({ projects: 'all', areas: noLoad }, null),
    danaSeenBy(makeLooking('none', 'none'), null),
    danaSeenBy({ projects: 'all', areas: { ...noLoad, people: 'none' } }, 'dev-1'),
    danaSeenBy({ projects: 'all', areas: { ...noLoad, people: 'none' } }, 'pm-1'),
    danaSeenBy({ ...ROLE_TEMPLATES.client, projects: 'all' }, null),
  ].map((dana) => [dana?.weeks, dana?.countries]);
  const [set, unset] = [
    [[makeWeek()], [makeCountry()]],
    [undefined, undefined],
  ];
  assert.deepEqual(days, [set, set, set, set, set, unset, unset]);
});

test('#265 AC6: that a name is the person’s own choice goes to them alone, whatever the others may see', () => {
  const people = makePeopleAway(['dev-1', 'pm-1']).people.map((one) => ({ ...one, named: 'person' as const }));
  const seen = ['dev-1', 'pm-1', null].map((person) =>
    planSeen(makeEmptyPlan({ people }), makeViewer(ROLE_TEMPLATES.owner, person)).people.map((one) => [
      one.id,
      'named' in one,
    ]),
  );
  assert.deepEqual(seen, [
    [
      ['dev-1', true],
      ['pm-1', false],
    ],
    [
      ['dev-1', false],
      ['pm-1', true],
    ],
    [
      ['dev-1', false],
      ['pm-1', false],
    ],
  ]);
});

test('#426 AC6: the days of leave go to the person and to one who edits time off, with the days they are counted from', () => {
  const { areas } = ROLE_TEMPLATES.client;
  const kept = (dana: GanttPerson | undefined): unknown => [dana?.leave, dana?.weeks, dana?.countries];
  const seen = [
    ...[ROLE_TEMPLATES.owner, ROLE_TEMPLATES.manager].map((access) => danaSeenBy(access, null)),
    danaSeenBy({ projects: 'all', areas: { ...areas, timeOff: 'edit' } }, 'pm-1'),
    danaSeenBy({ projects: 'all', areas }, 'dev-1'),
  ].map(kept);
  assert.deepEqual(
    seen,
    Array.from(seen, () => [SET.leave, SET.weeks, SET.countries]),
  );
  const others = [
    danaSeenBy(ROLE_TEMPLATES.member, 'pm-1'),
    danaSeenBy(ROLE_TEMPLATES.finance, null),
    danaSeenBy({ projects: 'all', areas: { ...ROLE_TEMPLATES.owner.areas, timeOff: 'view' } }, 'pm-1'),
  ];
  assert.deepEqual(
    others.map((dana) => [dana !== undefined, dana !== undefined && 'leave' in dana]),
    [
      [true, false],
      [true, false],
      [true, false],
    ],
  );
});
