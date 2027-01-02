// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping a card through the use case (#12): judged on the plan as the one asking sees it, at the workspace's own time,
 * answered as they see it, over whichever workspace the copy holds.
 *
 * @remarks
 * Dana (`dev-1`) is on a team with Pat (`pm-1`), who owns the workspace; now is 14:05 on 9 Dec 2026.
 */
import assert from 'node:assert/strict';
import type { GanttPerson, RoleRows } from '@vikha/domain';
import { test } from 'vitest';
import type { CardSent } from '../../src/domain/keepingCards.ts';
import { heldPeople } from '../../src/application/heldPeople.ts';
import { NotFoundError } from '../../src/application/money.ts';
import { keepCard } from '../../src/application/personCards.ts';
import { withRecords } from '../../src/application/planRecords.ts';
import { LackingRightError, OF_PEOPLE } from '../../src/domain/needs.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { ConflictError } from '../../src/domain/conflict.ts';
import { teamFrom } from '../../src/domain/team.ts';
import {
  makeAgreement,
  makeCardChange,
  makeCardFields,
  makeCardSent,
  makeCardStep,
  makeKeptCard,
  MemoryCards,
} from '../cards.ts';
import { makeKeptWorkspace, makeNewcomer, makeSeedTeam, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeEmptyPlan, makePeopleAway } from '../planning.ts';
import { MemoryPayments } from '../support.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { rightsByEach, rightsTo } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';
import { askerWith } from '../savers.ts';

/** The two on the plan, with no project. */
const GROUND = { projects: [], people: [{ id: 'dev-1' }, { id: 'pm-1' }] };

/** Dana, who edits people and sees no money unless said, making this person a lead over this version. */
function byDana(
  cards: MemoryCards,
  person: string,
  over: { seen?: number; access?: Access; rights?: Rights; card?: CardSent } = {},
): Promise<GanttPerson> {
  const settings = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('pat') });
  const team = () => Promise.resolve(teamFrom(makeSeedTeam()));
  const copy = { held: () => makeKeptWorkspace({ settings }), team };
  const { people } = makePeopleAway(['dev-1', 'pm-1']);
  const last = () => withRecords(makeEmptyPlan({ people }), { payments: new MemoryPayments(), cards }, (id) => id);
  const { areas } = ROLE_TEMPLATES.member;
  const { seen = 0, access = { projects: 'all', areas: { ...areas, people: 'edit' } } } = over;
  const sources = { plans: { last }, copy, clock: { minute: () => '2026-12-09T14:05' }, cards };
  const who = {
    asker: askerWith(over.rights ?? rightsTo(access, 'dev-1'), makeEmail()),
    change: makeCardChange({ by: 'dev-1' }),
  };
  return keepCard(sources, { person, seen, card: over.card ?? makeCardSent({ role: 'Lead' }) }, who);
}

test('AC1 AC3: the person comes back with the card as the one who saved it sees it, the agreement kept as it was', async () => {
  const cards = new MemoryCards(makeKeptCard({ person: 'pm-1' }));
  const { id, card } = await byDana(cards, 'pm-1');
  const line = { ...makeCardChange({ by: 'dev-1' }), at: '2026-12-09T14:05', money: false };
  assert.deepEqual([id, card], ['pm-1', { ...makeCardSent({ role: 'Lead' }), log: [line] }]);
  assert.equal((await cards.all())[0]?.terms, 'By the hour');
});

test('AC2: on their own card a person is sent the agreement', async () => {
  const { card } = await byDana(new MemoryCards(makeKeptCard()), 'dev-1');
  assert.deepEqual(card && { ...card, log: [] }, {
    ...{ ...makeCardSent({ role: 'Lead' }), ...makeAgreement() },
    log: [],
  });
});

test('AC6: a card changed since it was opened stays as it is', async () => {
  const held = makeKeptCard({ person: 'pm-1', log: [makeCardStep()] });
  const cards = new MemoryCards(held);
  await assert.rejects(byDana(cards, 'pm-1', { seen: 0 }), ConflictError);
  assert.deepEqual(await cards.all(), [held]);
});

test('a person the plan does not name to the one asking is not found', async () => {
  const cards = new MemoryCards();
  await assert.rejects(byDana(cards, 'dev-9'), new NotFoundError('dev-9'));
  const access: Access = { ...ROLE_TEMPLATES.manager, projects: ['site'] };
  await assert.rejects(byDana(cards, 'pm-1', { access }), new NotFoundError('pm-1'));
  assert.deepEqual(await cards.all(), []);
});

test('a person whose card is only open to the one asking is not changed by them', async () => {
  const cards = new MemoryCards();
  const { areas } = ROLE_TEMPLATES.member;
  const access: Access = { projects: 'all', areas: { ...areas, people: 'view' } };
  await assert.rejects(byDana(cards, 'pm-1', { access }), LackingRightError);
  assert.deepEqual(await cards.all(), []);
});

test('the cards served are of whichever workspace the copy holds at each call', async () => {
  const { copy, cards } = await openCopy();
  const held = heldPeople(copy).cards;
  await copy.welcome(makeNewcomer());
  const change = { card: makeCardFields(), step: makeCardStep() };
  const kept = await held.change({ id: 'dev-1', seen: 0 }, () => change);
  assert.deepEqual([await held.all(), await cards.all()], [[kept], [kept]]);
});

test('one who is not sent a card changes nothing in it, first or later, though they may change what was agreed to', async () => {
  const cards = new MemoryCards();
  const [see, change] = [
    { do: ['see'], whose: 'all' },
    { do: ['see', 'change'], whose: 'all' },
  ] as const;
  const by = (can: RoleRows): Rights => rightsByEach([[{ load: see, ...can }, 'all']], GROUND, 'dev-1');
  const refusal = new LackingRightError(OF_PEOPLE.seen);
  await assert.rejects(byDana(cards, 'pm-1', { rights: by({ contracts: change }) }), refusal);
  assert.deepEqual(await cards.all(), []);
  const card = { ...makeCardSent(), ...makeAgreement({ terms: 'By the day' }) };
  await byDana(cards, 'pm-1', { rights: by({ people: change }), card: makeCardSent({ role: 'Lead' }) });
  const agreed = { rights: by({ people: see, contracts: change }), seen: 1, card: { ...card, role: 'Lead' } };
  await byDana(cards, 'pm-1', agreed);
  assert.deepEqual(
    (await cards.all()).map(({ role, terms }) => [role, terms]),
    [['Lead', 'By the day']],
  );
});
