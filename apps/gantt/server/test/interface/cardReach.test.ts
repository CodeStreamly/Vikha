// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * People's cards and the notes on them over HTTP (#12): a card is kept by one who may edit people, each recorded by
 * whoever the request comes from, and answered as they may see it; a note is kept and read by its author alone.
 *
 * @remarks
 * Dana (`dev-1`) signs in (`test/grantPeople.ts`), Nadia owning the copy. The plan names Dana and Pat (`pm-1`), and the
 * copy's clock says `now in Europe/Kyiv`.
 */
import assert from 'node:assert/strict';
import type { AccessLevel, GanttPerson, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { withRecords } from '../../src/application/planRecords.ts';
import type { CardSent, KeptCard } from '../../src/domain/keepingCards.ts';
import { posted, read, toCopy } from '../authorizing.ts';
import {
  makeAgreement,
  makeCardChange,
  makeCardSent,
  makeCountry,
  makeKeptCard,
  makeLeaveYear,
  makeWeek,
  MemoryCards,
  MemoryNotes,
} from '../cards.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, fromDana, toldBy, type DanasClient } from '../grantPeople.ts';
import { makeEmptyPlan, makePeopleAway } from '../planning.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MemoryPayments } from '../support.ts';

/** Dana's client with the stores behind her copy. */
type Carded = DanasClient & { readonly cards: MemoryCards; readonly notes: MemoryNotes };

/** Dana's client over a plan with Dana and Pat and these cards kept, Dana a member with these rights. */
async function carded(dana: Partial<WorkspaceMember>, ...kept: readonly KeptCard[]): Promise<Carded> {
  const [cards, notes] = [new MemoryCards(...kept), new MemoryNotes()];
  const { plan: plans } = await services(folder(), new KeptReports());
  const { people } = makePeopleAway(['dev-1', 'pm-1']);
  const last = () => withRecords(makeEmptyPlan({ people }), { payments: new MemoryPayments(), cards }, (id) => id);
  const plan = Object.assign(plans, { last, refresh: last });
  return { ...(await danasClient('propose', { dana, swapped: { plan, cards, notes } })), cards, notes };
}

/** A member with these looks at the people, the money and the time off. */
function makeLooking(people: AccessLevel, money: AccessLevel, timeOff: AccessLevel = 'view'): Partial<WorkspaceMember> {
  return { role: 'member', access: { areas: { people, money, timeOff } } };
}

/** What Dana is answered when she saves this person's card, opened at this length of its history. */
async function savedBy(dana: DanasClient, person: string, card: object, seen = 0): Promise<[number, unknown]> {
  const change = makeCardChange({ by: 'pm-1' });
  return read(await dana.fetch(fromDana(posted(`/api/people/${person}/card`, { seen, card, change }))));
}

/** The people on the plan Dana opens. */
async function peopleOf(dana: DanasClient): Promise<GanttPerson[]> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const people = z.array(z.custom<GanttPerson>((value) => typeof value === 'object'));
  return z.object({ plan: z.object({ people }) }).parse(answer).plan.people;
}

/** What Dana is answered when she keeps this note. */
async function noted(dana: DanasClient, note: object): Promise<[number, unknown]> {
  const body = JSON.stringify(note);
  const headers = { 'Content-Type': 'application/json', 'Content-Length': String(body.length) };
  return read(await dana.fetch(fromDana(toCopy('/api/notes', { method: 'PUT', body, headers }))));
}

/** The notes Dana reads. */
async function notesOf(dana: DanasClient): Promise<[number, unknown]> {
  return read(await dana.fetch(fromDana(toCopy('/api/notes'))));
}

/** Pat's card as Dana left it, with what else it says. */
function patsCard(more: Partial<CardSent>): object {
  const line = { ...makeCardChange({ by: 'dev-1' }), at: 'now in Europe/Kyiv' };
  return { ...makeCardSent(), ...more, log: [line] };
}

test('AC1 AC2: one who edits people and sees money keeps the whole card, recorded by them whoever the page names', async () => {
  const dana = await carded(makeLooking('edit', 'view'));
  const sent = { ...makeCardSent(), ...makeAgreement() };
  const [status, answer] = await savedBy(dana, 'pm-1', sent);
  const { people } = makePeopleAway(['pm-1']);
  const person = { ...people[0], card: patsCard(makeAgreement()), weeks: [], countries: [] };
  assert.deepEqual([status, answer], [200, { person }]);
  assert.deepEqual((await peopleOf(dana))[1], person);
});

test('AC2 AC3: one who sees no money is sent no agreement, and what they save leaves it as it was', async () => {
  const dana = await carded(makeLooking('edit', 'none'), makeKeptCard({ person: 'pm-1' }));
  const { card } = (await peopleOf(dana))[1] ?? {};
  assert.deepEqual(card, { ...makeCardSent(), log: [] });
  const [status, answer] = await savedBy(
    dana,
    'pm-1',
    makeCardSent({ role: 'Lead', ...makeAgreement({ terms: 'x' }) }),
  );
  const shown = z.object({ person: z.object({ card: z.record(z.string(), z.unknown()) }) }).parse(answer).person.card;
  assert.deepEqual([status, shown['role'], 'terms' in shown], [200, 'Lead', false]);
  assert.equal(dana.cards.kept.get('pm-1')?.terms, 'By the hour');
});

test('AC4: one who only sees people is refused with 403 on a colleague’s card and on their own', async () => {
  const dana = await carded(makeLooking('view', 'edit'));
  const refused = [await savedBy(dana, 'pm-1', makeCardSent()), await savedBy(dana, 'dev-1', makeCardSent())];
  assert.deepEqual([refused.map(([status]) => status), await dana.cards.all()], [[403, 403], []]);
});

test('#424 AC2: a week set by one who may edit people is on the plan and told to an agent, and may be taken back', async () => {
  const dana = await carded(makeLooking('edit', 'none'));
  const weeks = [makeWeek()];
  const [status] = await savedBy(dana, 'pm-1', { ...makeCardSent(), weeks });
  assert.deepEqual([status, (await peopleOf(dana))[1]?.weeks], [200, weeks]);
  const agents = z.object({ people: z.array(z.object({ weeks: z.unknown().optional() })) });
  assert.deepEqual(agents.parse(JSON.parse(await toldBy(dana, 'read_people'))).people[1]?.weeks, weeks);
  await savedBy(dana, 'pm-1', { ...makeCardSent(), weeks: [] }, 1);
  assert.deepEqual((await peopleOf(dana))[1]?.weeks, []);
});

test('#425 AC5: a country set by one who may edit people is on the plan and told to an agent; without that right, 403', async () => {
  const [dana, looking] = [await carded(makeLooking('edit', 'none')), await carded(makeLooking('view', 'edit'))];
  const countries = [makeCountry(), makeCountry({ from: '2027-01-04', country: null })];
  const card = { ...makeCardSent(), countries };
  const [status] = await savedBy(dana, 'pm-1', card);
  const agents = z.object({ people: z.array(z.object({ countries: z.unknown().optional() })) });
  const told = agents.parse(JSON.parse(await toldBy(dana, 'read_people'))).people[1]?.countries;
  assert.deepEqual([status, (await peopleOf(dana))[1]?.countries, told], [200, countries, countries]);
  const [refused] = await savedBy(looking, 'dev-1', card);
  assert.deepEqual([refused, await looking.cards.all()], [403, []]);
});

test('#424 AC5: a week set without the right to edit people is refused with 403, one’s own too', async () => {
  const dana = await carded(makeLooking('view', 'edit'));
  const card = { ...makeCardSent(), weeks: [makeWeek()] };
  const refused = [await savedBy(dana, 'pm-1', card), await savedBy(dana, 'dev-1', card)];
  assert.deepEqual([refused.map(([status]) => status), await dana.cards.all()], [[403, 403], []]);
});

test('#426 AC1: days of leave set by one who edits people and time off are on the plan, and an agent is told what is left', async () => {
  const dana = await carded(makeLooking('edit', 'none', 'edit'));
  const [status] = await savedBy(dana, 'pm-1', { ...makeCardSent(), leave: { days: 24 } });
  const agents = z.object({ people: z.array(z.object({ leave: z.unknown().optional() })) });
  const told = agents.parse(JSON.parse(await toldBy(dana, 'read_people'))).people.map(({ leave }) => leave);
  assert.deepEqual(
    [status, (await peopleOf(dana))[1]?.leave, told],
    [200, { days: 24 }, [undefined, [makeLeaveYear()]]],
  );
});

test('#426 AC6: one who edits people but not time off is told no days of leave, and changes none; one’s own neither', async () => {
  const [pats, danas] = [makeKeptCard({ person: 'pm-1', leave: { days: 24 } }), makeKeptCard({ leave: { days: 20 } })];
  const dana = await carded(makeLooking('edit', 'none'), pats, danas);
  assert.deepEqual(
    (await peopleOf(dana)).map(({ leave }) => leave),
    [{ days: 20 }, undefined],
  );
  const card = { ...makeCardSent({ role: 'Lead' }), leave: { days: 99 } };
  const saved = [await savedBy(dana, 'pm-1', card), await savedBy(dana, 'dev-1', card)];
  const shown = z.object({ person: z.object({ leave: z.unknown().optional() }) });
  assert.deepEqual(
    saved.map(([status, answer]) => [status, shown.parse(answer).person.leave]),
    [
      [200, undefined],
      [200, { days: 20 }],
    ],
  );
  assert.deepEqual(
    [dana.cards.kept.get('pm-1')?.leave, dana.cards.kept.get('dev-1')?.leave],
    [pats.leave, danas.leave],
  );
});

test('AC6: a card a colleague changed since it was opened is refused with 409, and stays', async () => {
  const dana = await carded(makeLooking('edit', 'edit'));
  const first = await savedBy(dana, 'pm-1', makeCardSent());
  const [status] = await savedBy(dana, 'pm-1', makeCardSent({ role: 'Lead' }), 0);
  assert.deepEqual([first[0], status, dana.cards.kept.get('pm-1')?.role], [200, 409, 'Developer']);
});

test('a card that does not fit is refused with its field, and a body of another shape as malformed', async () => {
  const dana = await carded(makeLooking('edit', 'edit'));
  assert.deepEqual(await savedBy(dana, 'pm-1', makeCardSent({ email: 'at home' })), [
    422,
    { error: 'this is no e-mail address', field: 'email' },
  ]);
  const wrong = [
    ...[{ tz: 'Mars/Base' }, { contract: 'partner' }, { contractFrom: '2026-02-30' }, { rate: 90 }],
    ...[{ weeks: [makeWeek({ from: 'Monday' })] }, { weeks: [makeWeek({ hours: [8, 8] })] }],
    ...[{ countries: [{ from: 'Monday', country: 'PL' }] }, { countries: [{ from: '2026-12-07', country: 'FR' }] }],
    ...[{ leave: 24 }, { leave: { days: '24' } }],
  ];
  const answers = await Promise.all(wrong.map((over) => savedBy(dana, 'pm-1', { ...makeCardSent(), ...over })));
  const [nobody] = await savedBy(dana, 'dev-9', makeCardSent());
  assert.deepEqual([answers.map(([status]) => status), nobody], [wrong.map(() => 400), 404]);
  assert.deepEqual(await dana.cards.all(), []);
});

test('AC5: a note is answered to its author alone, and is in no plan and no answer to their agent', async () => {
  const dana = await carded(makeLooking('view', 'none'));
  await dana.notes.keep(makeEmail('nadia'), 'dev-1', { text: 'Nadia’s own', at: '2026-12-09T14:05' });
  const note = { text: 'Likes a call', at: 'now in Europe/Kyiv' };
  assert.deepEqual(await noted(dana, { person: 'pm-1', text: ' Likes a call ' }), [200, { note }]);
  assert.deepEqual(await notesOf(dana), [200, { notes: { 'pm-1': note } }]);
  const told = [await toldBy(dana, 'read_people'), await toldBy(dana, 'read_plan'), await peopleOf(dana)];
  assert.equal(JSON.stringify(told).includes('Likes a call'), false);
});

test('AC5: an emptied note is gone; one on nobody, too long, or without the people area is refused', async () => {
  const dana = await carded(makeLooking('view', 'none'));
  await noted(dana, { person: 'pm-1', text: 'One' });
  assert.deepEqual(await noted(dana, { person: 'pm-1', text: '' }), [200, { note: null }]);
  assert.deepEqual(await notesOf(dana), [200, { notes: {} }]);
  const refused = [
    await noted(dana, { person: 'dev-9', text: 'x' }),
    await noted(dana, { person: 'pm-1', text: 'x'.repeat(5001) }),
    await noted(dana, { person: 'pm-1' }),
    await noted(await carded(makeLooking('none', 'none')), { person: 'dev-1', text: 'x' }),
  ];
  assert.deepEqual(
    refused.map(([status]) => status),
    [404, 422, 400, 403],
  );
});

test('AC7: an agent is told of each card what the person it acts for sees', async () => {
  const card = makeKeptCard({ person: 'pm-1' });
  const [seeing, not] = [
    await carded(makeLooking('view', 'view'), card),
    await carded(makeLooking('view', 'none'), card),
  ];
  const cards = z.object({ people: z.array(z.object({ card: z.unknown().optional() })) });
  const told = async (dana: DanasClient): Promise<unknown> =>
    cards.parse(JSON.parse(await toldBy(dana, 'read_people'))).people[1]?.card;
  assert.deepEqual(
    [await told(seeing), await told(not)],
    [
      { ...makeCardSent(), ...makeAgreement(), log: [] },
      { ...makeCardSent(), log: [] },
    ],
  );
});
