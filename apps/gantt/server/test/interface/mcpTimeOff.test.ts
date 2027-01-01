// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Time off asked for, entered, changed, decided on and taken back over MCP (#815): by the page's own rules and rights,
 * each line of its history signed as an agent's.
 *
 * @remarks
 * Dana's client works over a plan with Dana (`dev-1`) and Pat (`pm-1`).
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { danasPeopleClient, type DanasClient } from '../grantPeople.ts';
import { makeSigned } from '../taskingAgent.ts';
import { FIRST_ID, makeKeptTimeOff, MemoryTimeOff } from '../timeOff.ts';
import { told } from '../toolWords.ts';
import { callerOf } from '../workingAgent.ts';

/** One who may edit time off. */
const DECIDER = { role: 'member', access: { projects: 'all', areas: { timeOff: 'edit' } } } as const;

/** Dana's client over this time off, Dana one who may edit it unless given, and what a tool answers it: the time off, or why not. */
async function asking(
  dana: Partial<WorkspaceMember> = DECIDER,
  ...kept: readonly KeptTimeOff[]
): Promise<{
  readonly client: DanasClient & { readonly timeOff: MemoryTimeOff };
  readonly call: (name: string, args: Readonly<Record<string, unknown>>) => Promise<unknown>;
}> {
  const client = await danasPeopleClient({ timeOff: new MemoryTimeOff(...kept) }, dana);
  const calling = callerOf(client);
  return { client, call: async (name, args) => (await calling(name, { ...args, ...makeSigned(name) }))[1] };
}

/** Where the first time off kept stands, its reason and days, and what the last line of its history says. */
async function first(timeOff: MemoryTimeOff): Promise<unknown[]> {
  const [held] = await timeOff.all();
  const line = held?.log.at(-1);
  return [held?.state, held?.reason, held?.from, held?.to, line?.by, line?.agent, line?.summary, line?.comment];
}

test('AC2: one who may edit time off has it entered for anybody, approved at once, signed as their agent’s', async () => {
  const { client, call } = await asking();
  const days = { from: '2026-12-07', to: '2026-12-09' };
  await call('add_time_off', { person: 'pm-1', ...days, kind: 'sick', note: 'Flu' });
  const said = 'Person pm-1: time off added, 2026-12-07 to 2026-12-09';
  assert.deepEqual(await first(client.timeOff), ['approved', '', days.from, days.to, 'dev-1', 'Agent', said, 'agreed']);
});

test('AC2: a member’s agent asks for their own, and it waits for a decision', async () => {
  const { client, call } = await asking({ role: 'member' });
  const answer = await call('add_time_off', { person: 'dev-1', from: '2026-12-07', hours: 4 });
  const day = '2026-12-07';
  const said = `Person dev-1: time off asked for, ${day}, 4 h`;
  assert.deepEqual(await first(client.timeOff), ['asked', '', day, day, 'dev-1', 'Agent', said, 'agreed']);
  const [held] = await client.timeOff.all();
  assert.deepEqual([answer, held?.kind, held?.note], [{ timeOff: held }, 'leave', '']);
});

test('AC2: an agent approves time off that waits, and declines it with the reason', async () => {
  const pats = makeKeptTimeOff({ person: 'pm-1' });
  const [yes, no] = [await asking(DECIDER, pats), await asking(DECIDER, pats)];
  await yes.call('decide_time_off', { timeOff: FIRST_ID, decision: 'approve' });
  await no.call('decide_time_off', { timeOff: FIRST_ID, decision: 'decline', reason: 'We ship' });
  const line = (what: string): string => `Person pm-1: time off ${what}, 2026-12-07 to 2026-12-09`;
  const days = ['2026-12-07', '2026-12-09'];
  assert.deepEqual(
    [await first(yes.client.timeOff), await first(no.client.timeOff)],
    [
      ['approved', '', ...days, 'dev-1', 'Agent', line('approved'), 'agreed'],
      ['declined', 'We ship', ...days, 'dev-1', 'Agent', line('declined'), 'agreed'],
    ],
  );
});

test('AC2 AC3: an agent changes only what it names of approved time off, and takes it back', async () => {
  const { client, call } = await asking(DECIDER, makeKeptTimeOff({ person: 'pm-1', state: 'approved' }));
  await call('change_time_off', { timeOff: FIRST_ID, to: '2026-12-07' });
  const changed = await first(client.timeOff);
  await call('withdraw_time_off', { timeOff: FIRST_ID });
  const [held] = await client.timeOff.all();
  const line = 'Person pm-1: time off';
  const day = '2026-12-07';
  assert.deepEqual(changed, ['approved', '', day, day, 'dev-1', 'Agent', `${line} changed, ${day}`, 'agreed']);
  assert.deepEqual([held?.state, held?.note, held?.kind, held?.log.length], ['withdrawn', 'Trip', 'leave', 2]);
  assert.equal(held?.log.at(-1)?.summary, `${line} withdrawn, ${day}`);
});

test('AC2: an agent changes the time off it names, not another', async () => {
  const id = `${FIRST_ID.slice(0, -1)}2`;
  const pats = makeKeptTimeOff({ person: 'pm-1', state: 'approved' });
  const both = [pats, { ...pats, id }];
  const { client, call } = await asking(DECIDER, ...both);
  await call('change_time_off', { timeOff: id, note: 'Moved' });
  assert.deepEqual(
    (await client.timeOff.all()).map((held) => [held.id, held.note]),
    [
      [FIRST_ID, 'Trip'],
      [id, 'Moved'],
    ],
  );
});

/** What a client is told of the fields every tool of the time off shares. */
const [WHICH, HOURS, NOTE] = [
  'The id of the time off (read_people)',
  'The hours, when it is part of one day; null: whole days',
  'What those who decide should know; only they and the person see it',
];

test('AC2: a client is told how time off is asked for and changed', async () => {
  assert.deepEqual(
    [await told('add_time_off'), await told('change_time_off')],
    [
      [
        'Keeps time off in Vikha. For one who decides on that person’s time off it is entered and approved at once; anybody else asks for their own, or for one whose time off they may enter, and it waits for a decision. The answer’s state says which. Only approved time off takes hours from the person.',
        {
          ...{ person: 'Whose, by the id read_people gives', from: undefined },
          ...{ to: 'The last day; left out: the first one', hours: HOURS, kind: undefined, note: NOTE },
        },
        ['person', 'from'],
      ],
      [
        'Changes the days, the hours, the kind or the note of approved time off and leaves the rest as it is. Only for one who may edit time off. Its history keeps what it was before.',
        { timeOff: WHICH, from: undefined, to: undefined, hours: HOURS, kind: undefined, note: NOTE },
        ['timeOff'],
      ],
    ],
  );
});

test('AC2: a client is told how time off is decided on and taken back', async () => {
  const reason = 'Why it is declined, told to the person: a decline needs it';
  assert.deepEqual(
    [await told('decide_time_off'), await told('withdraw_time_off')],
    [
      [
        'Answers time off that waits for a decision. Only for one who may edit time off.',
        { timeOff: WHICH, decision: undefined, reason },
        ['timeOff', 'decision'],
      ],
      [
        'Takes back time off that waits or is approved: a person their own until its last day has passed, one who may edit time off anybody’s that is approved. It stays in the history.',
        { timeOff: WHICH },
        ['timeOff'],
      ],
    ],
  );
});

/** The ids of the time off `read_people` tells Dana's client, those of each person together. */
async function idsRead({ call }: Awaited<ReturnType<typeof asking>>): Promise<unknown> {
  const people = z.object({ people: z.array(z.object({ timeOff: z.array(z.object({ id: z.string().optional() })) })) });
  return people.parse(await call('read_people', {})).people.map(({ timeOff }) => timeOff.map(({ id }) => id));
}

test('AC2: the id of time off is read by whom it is theirs or who may decide, not by a colleague', async () => {
  const pats = makeKeptTimeOff({ person: 'pm-1', state: 'approved' });
  const [decider, own] = [await asking(DECIDER, pats), await asking({ role: 'member' }, makeKeptTimeOff())];
  const colleague = await asking({ role: 'member' }, pats);
  assert.deepEqual(
    [await idsRead(decider), await idsRead(own), await idsRead(colleague)],
    [
      [[], [FIRST_ID]],
      [[FIRST_ID], []],
      [[], [undefined]],
    ],
  );
});

/** What an agent is told of time off that is not there for its person. */
const UNSEEN = `No time off «${FIRST_ID}» among those that may be changed`;

test('AC4: what the page refuses of time off is refused to an agent, and nothing is changed', async () => {
  const [waiting, pats] = [makeKeptTimeOff(), makeKeptTimeOff({ person: 'pm-1' })];
  const member = await asking({ role: 'member' }, waiting);
  const other = await asking({ role: 'member' }, makeKeptTimeOff({ person: 'pm-1', state: 'approved' }));
  const decider = await asking(DECIDER, pats);
  const which = { timeOff: FIRST_ID };
  assert.deepEqual(
    [
      await member.call('add_time_off', { person: 'pm-1', from: '2026-12-07' }),
      await member.call('decide_time_off', { ...which, decision: 'approve' }),
      await other.call('withdraw_time_off', which),
      await decider.call('decide_time_off', { ...which, decision: 'decline' }),
      await decider.call('change_time_off', { ...which, note: 'Later' }),
      await decider.call('add_time_off', { person: 'pm-1', from: '2026-12-07', to: '2026-12-01' }),
    ],
    [
      'A person asks for their own time off only',
      'Nobody but the owner decides on their own time off: ask one who may edit time off',
      UNSEEN,
      'a decline needs its reason (up to 2000 characters)',
      'this time off is asked: that cannot be done to it now',
      'the last day cannot be before the first',
    ],
  );
  assert.deepEqual([await member.client.timeOff.all(), await decider.client.timeOff.all()], [[waiting], [pats]]);
});
