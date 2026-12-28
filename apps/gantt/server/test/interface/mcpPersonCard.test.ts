// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's card changed over MCP (#815): by the page's own rules and rights, only in the fields named, the line of its
 * history signed as an agent's.
 *
 * @remarks
 * Dana's client works over a plan with Dana (`dev-1`) and Pat (`pm-1`).
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import type { KeptCard } from '../../src/domain/keepingCards.ts';
import { makeAgreement, makeCardSent, makeCountry, makeKeptCard, makeWeek, MemoryCards } from '../cards.ts';
import { danasPeopleClient } from '../grantPeople.ts';
import { AGREED } from '../taskingAgent.ts';
import { told } from '../toolWords.ts';
import { callerOf } from '../workingAgent.ts';

/** One who may edit people and time off, and sees money. */
const MANAGER = { role: 'manager', access: { projects: 'all' } } as const;

/** One who may edit people, and may only see time off. */
const NO_LEAVE = { role: 'member', access: { areas: { people: 'edit', timeOff: 'view' } } } as const;

/** Dana's client over these cards, Dana a manager unless given, and what `change_person` answers it. */
async function carding(
  dana: Partial<WorkspaceMember> = MANAGER,
  ...kept: readonly KeptCard[]
): Promise<{
  readonly cards: MemoryCards;
  readonly change: (args: Readonly<Record<string, unknown>>) => Promise<unknown>;
}> {
  const cards = new MemoryCards(...kept);
  const calling = callerOf(await danasPeopleClient({ cards }, dana));
  return { cards, change: async (args) => (await calling('change_person', { ...args, ...AGREED }))[1] };
}

test('AC2: an agent fills the card of somebody nobody said anything of, signed as an agent’s', async () => {
  const { cards, change } = await carding();
  await change({ person: 'pm-1', role: 'Lead', tz: 'Europe/Kyiv' });
  const { log, ...card } = cards.kept.get('pm-1') ?? makeKeptCard();
  assert.deepEqual(card, {
    ...{ person: 'pm-1', role: 'Lead', email: '', chat: '', tz: 'Europe/Kyiv' },
    ...{ contract: 'none', contractFrom: null, contractTo: null, terms: '' },
    ...{ weeks: [], countries: [], leave: null },
  });
  assert.deepEqual(
    log.map(({ by, summary, comment }) => [by, summary, comment]),
    [['dev-1', 'Agent on behalf of Dana: Person pm-1: role, time zone', 'agreed']],
  );
});

test('AC2: an agent changes only what it names of a card, the agreement staying as it was', async () => {
  const { cards, change } = await carding(MANAGER, makeKeptCard({ person: 'pm-1' }));
  const days = { weeks: [makeWeek()], countries: [makeCountry()], leave: { days: 24 } };
  await change({ person: 'pm-1', ...days });
  const { log, ...card } = cards.kept.get('pm-1') ?? makeKeptCard();
  assert.deepEqual(card, { person: 'pm-1', ...makeCardSent(), ...makeAgreement(), ...days });
  assert.equal(log[0]?.summary, 'Agent on behalf of Dana: Person pm-1: days of leave, working week, public holidays');
});

test('AC2: one who may not edit time off changes the rest of a card through their agent', async () => {
  const { cards, change } = await carding(NO_LEAVE);
  await change({ person: 'pm-1', chat: '@pat' });
  const { role, email, chat, tz } = cards.kept.get('pm-1') ?? makeKeptCard();
  assert.deepEqual([role, email, chat, tz], ['', '', '@pat', '']);
});

test('AC3: an agent takes a change of a card back by saying what was there', async () => {
  const { cards, change } = await carding(MANAGER, makeKeptCard({ person: 'pm-1' }));
  await change({ person: 'pm-1', chat: '@pat', email: '' });
  await change({ person: 'pm-1', ...makeCardSent() });
  const { log, ...card } = cards.kept.get('pm-1') ?? makeKeptCard();
  assert.deepEqual([{ ...card, log: [] }, log.length], [makeKeptCard({ person: 'pm-1' }), 2]);
});

test('AC4: what the page refuses of a card is refused to an agent, and nothing is changed', async () => {
  const pats = await carding(MANAGER, makeKeptCard({ person: 'pm-1' }));
  const other = await carding(NO_LEAVE);
  const member = await carding({ role: 'member' });
  assert.deepEqual(
    [
      await pats.change({ person: 'pm-1', email: 'nowhere' }),
      await pats.change({ person: 'pm-1' }),
      await pats.change({ person: 'dev-9', role: 'Lead' }),
      await other.change({ person: 'pm-1', role: 'Lead', leave: { days: 24 } }),
      await member.change({ person: 'dev-1', role: 'Lead' }),
    ],
    [
      'this is no e-mail address',
      'Name at least one field to change',
      'No person «dev-9» among those that may be seen',
      'Only one who may edit time off sets the days of leave',
      'The person who allowed this client may not edit the people of this workspace',
    ],
  );
  assert.deepEqual([pats.cards.kept.get('pm-1')?.log, await other.cards.all(), await member.cards.all()], [[], [], []]);
});

test('AC2: a client is told how a card is changed and what stays the page’s', async () => {
  assert.deepEqual(await told('change_person'), [
    'Changes the fields named of a person’s card and leaves the others as they are: what they do, how they are reached, their working weeks, whose public holidays are theirs, and their days of leave a year. Only for one who may edit people. What a person agreed to (the contract, its days and terms) is changed on the page.',
    {
      person: 'Whose card, by the id read_people gives',
      role: undefined,
      email: undefined,
      chat: 'Their messenger, as they are reached there',
      tz: 'The time zone by its IANA name, such as Europe/Kyiv; empty: not said',
      leave: 'The days of leave a year; null: not counted. Only for one who may edit time off',
      weeks:
        'Every working week set, in place of those there: from which day, and the hours of its seven days from Monday',
      countries:
        'Whose public holidays are theirs, every one set, in place of those there: from which day, and the country; null: the workspace’s',
    },
    ['person'],
  ]);
});
