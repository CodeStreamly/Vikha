// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rights over people that only the page asks for: what somebody agreed to, who has which role and who is invited.
 *
 * @remarks
 * One who gives a role gives every act of it, so giving one is asked of a role with every act, of the same one short of
 * the act at hand, and of one with that act alone. The workspace is `test/oneRight.ts`'s.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { posted } from '../authorizing.ts';
import { makeAgreement, makeCardChange, makeCardSent, MemoryCards } from '../cards.ts';
import { makeEmail } from '../factories.ts';
import { danasPeopleClient, fromDana } from '../grantPeople.ts';
import { makeInvitee } from '../inviting.ts';
import { answeredOnPage, answeredWithin, EVERYTHING, roleWith, type Tick, type Work } from '../oneRight.ts';

/** What the page answers one who may do everything, one who may do all but this, and one who may do this alone. */
async function around(tick: Tick, page: Work['page']): Promise<unknown[]> {
  const others = EVERYTHING.filter((one) => one !== tick);
  return [
    await answeredOnPage(EVERYTHING, page),
    await answeredOnPage(others, page),
    await answeredOnPage([tick], page),
  ];
}

/** What is kept of Pat's role and terms once Dana, whose role has these acts alone, sends both; null when nothing is. */
async function agreed(ticks: readonly Tick[]): Promise<string[] | null> {
  const dana = await danasPeopleClient({ cards: new MemoryCards() }, {});
  dana.members.held.push(roleWith(ticks));
  const card = { ...makeCardSent(), ...makeAgreement({ terms: 'By the hour' }) };
  await dana.fetch(fromDana(posted('/api/people/pm-1/card', { seen: 0, card, change: makeCardChange() })));
  const kept = dana.cards.kept.get('pm-1');
  return kept === undefined ? null : [kept.role, kept.terms];
}

test('what somebody agreed to is changed by the right to change contracts, the rest of the card by that to change people', async () => {
  const without = (tick: Tick): Tick[] => EVERYTHING.filter((one) => one !== tick);
  const kept = [
    await agreed(['people.change', 'contracts.change']),
    await agreed(['contracts.change']),
    await agreed(['people.change']),
    await agreed(without('contracts.change')),
    await agreed(without('people.change')),
    await agreed(['timeOff.decide']),
  ];
  assert.deepEqual(kept, [['Developer', 'By the hour'], ['', 'By the hour'], ['Developer', ''], ...[null, null, null]]);
});

test('who has which role is changed by the right to change roles, and only by one who has all it gives', async () => {
  const member = workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance' });
  const page = ['/api/members', { member, note: 'keeps the books' }, 'PUT'] as const;
  const newcomer = [403, 'Only someone who may invite people brings a new one in'];
  assert.deepEqual(
    [await around('roles.change', page), await answeredOnPage(['roles.change', 'people.create'], page)],
    [
      ['done', [403, 'You may not edit the people of this workspace'], newcomer],
      [403, 'Nobody grants more than they hold themselves: charters, see'],
    ],
  );
  assert.deepEqual((await around('people.create', page))[1], newcomer);
});

test('somebody is invited by the right to add people, and only by one who may change roles too', async () => {
  assert.deepEqual(await around('people.create', ['/api/invitations', makeInvitee()]), [
    'done',
    [403, 'You may not edit the people of this workspace'],
    [403, 'Only someone who may edit the team changes a person’s access'],
  ]);
});

test('the card of somebody on none of the projects where one changes people stays as it is, though their load is open', async () => {
  const people = { do: ['see', 'change'], whose: 'projects' } as const;
  const card = { seen: 0, card: makeCardSent(), change: makeCardChange() };
  const work = {
    page: ['/api/people/pm-1/card', card],
    tool: ['change_person', { person: 'pm-1', chat: '@pat' }],
  } as const;
  assert.deepEqual(await answeredWithin('harbor', work, { people, load: { do: ['see'], whose: 'all' } }), [
    [403, 'You may not edit the people of this workspace'],
    'The person who allowed this client may not edit the people of this workspace',
  ]);
});
