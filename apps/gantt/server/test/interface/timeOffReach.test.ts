// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Time off over HTTP (#423): a person asks for their own and takes it back, one who may edit time off decides on it,
 * each recorded by whoever the request comes from, and refused to one who may not.
 *
 * @remarks
 * Dana (`dev-1`) signs in (`test/grantPeople.ts`), Nadia owning the copy. The plan names Dana and Pat (`pm-1`), and the
 * copy's clock says `now in Europe/Kyiv`.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, KeptTimeOff, TimeOffAction, WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { withRecords } from '../../src/application/planRecords.ts';
import type { TimeOffSent } from '../../src/domain/keepingTimeOff.ts';
import { posted, read, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeEmptyPlan, makePeopleAway } from '../planning.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MemoryPayments } from '../support.ts';
import { FIRST_ID, makeKeptTimeOff, makeSentTimeOff, makeTimeOffChange, MemoryTimeOff } from '../timeOff.ts';

/** Dana's client over a plan with Dana and Pat and this time off kept, Dana a member unless said. */
async function asking(
  dana: Partial<WorkspaceMember> = { role: 'member' },
  ...kept: readonly KeptTimeOff[]
): Promise<DanasClient & { readonly timeOff: MemoryTimeOff }> {
  const timeOff = new MemoryTimeOff(...kept);
  const { plan: plans } = await services(folder(), new KeptReports());
  const { people } = makePeopleAway(['dev-1', 'pm-1']);
  const last = () => withRecords(makeEmptyPlan({ people }), { payments: new MemoryPayments(), timeOff }, (id) => id);
  const plan = Object.assign(plans, { last, refresh: last });
  return { ...(await danasClient('propose', { dana, swapped: { plan, timeOff } })), timeOff };
}

/** What is sent: the action, the time off's id (none: it begins), the length of its history, its fields. */
interface Sent {
  readonly action: TimeOffAction;
  readonly id?: string | null;
  readonly seen?: number;
  readonly off?: Partial<TimeOffSent>;
}

/** What Dana is answered to this. */
async function answered(dana: DanasClient, { action, id = null, seen = 0, off }: Sent): Promise<[number, unknown]> {
  const change = makeTimeOffChange(action, { by: 'pm-1' });
  return read(await dana.fetch(fromDana(posted('/api/time-off', { id, seen, off: makeSentTimeOff(off), change }))));
}

/** The time off on the plan Dana opens. */
async function opened(dana: DanasClient): Promise<GanttPlan['timeOff']> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const plan = z.custom<GanttPlan>((value) => typeof value === 'object');
  return z.object({ plan }).parse(answer).plan.timeOff;
}

/** The time off as kept after these steps by Dana at the copy's minute. */
function keptBy(over: Partial<KeptTimeOff>, ...actions: readonly TimeOffAction[]): KeptTimeOff {
  const log = actions.map((action) => ({ ...makeTimeOffChange(action), at: 'now in Europe/Kyiv' }));
  return makeKeptTimeOff({ asked: 'now in Eur', log, ...over });
}

/** Dana with the right to edit time off. */
const DECIDER = { role: 'manager', access: { projects: 'all' } } as const;

test('AC1: what a member asks for is kept as waiting, asked by them whoever the page names, and shown to them', async () => {
  const dana = await asking();
  const waiting = keptBy({}, 'timeOff.ask');
  assert.deepEqual(await answered(dana, { action: 'timeOff.ask' }), [200, { timeOff: waiting }]);
  assert.deepEqual(await opened(dana), [waiting]);
});

test('#427: a body that says the calendar made the step is taken as the person’s own', async () => {
  const dana = await asking();
  const change = { ...makeTimeOffChange('timeOff.ask'), kind: 'cameFromCalendar' };
  const body = { id: null, seen: 0, off: makeSentTimeOff(), change };
  const answer = await read(await dana.fetch(fromDana(posted('/api/time-off', body))));
  const waiting = keptBy({}, 'timeOff.ask');
  assert.deepEqual([answer, await dana.timeOff.all()], [[200, { timeOff: waiting }], [waiting]]);
});

test('AC3 AC4: one who may edit time off approves, declines with a reason, and enters it approved', async () => {
  const pats = makeKeptTimeOff({ person: 'pm-1' });
  const dana = await asking(DECIDER, pats, { ...pats, id: FIRST_ID.replace('1', '2') });
  const states = z.object({ timeOff: z.object({ state: z.string(), reason: z.string(), by: z.string() }) });
  const answers = [
    await answered(dana, { action: 'timeOff.approve', id: FIRST_ID }),
    await answered(dana, { action: 'timeOff.decline', id: FIRST_ID.replace('1', '2'), off: { reason: 'We ship' } }),
    await answered(dana, { action: 'timeOff.add', off: { person: 'pm-1' } }),
  ];
  assert.deepEqual(
    answers.map(([status, body]) => [status, states.parse(body).timeOff]),
    [
      [200, { state: 'approved', reason: '', by: 'dev-1' }],
      [200, { state: 'declined', reason: 'We ship', by: 'dev-1' }],
      [200, { state: 'approved', reason: '', by: 'dev-1' }],
    ],
  );
});

test('AC6: a person takes back what they asked for, and its history keeps both steps', async () => {
  const dana = await asking(DECIDER);
  await answered(dana, { action: 'timeOff.ask' });
  const back = await answered(dana, { action: 'timeOff.withdraw', id: FIRST_ID, seen: 1 });
  assert.deepEqual(back, [200, { timeOff: keptBy({ state: 'withdrawn' }, 'timeOff.ask', 'timeOff.withdraw') }]);
});

test('AC7: a member who approves their own request or asks for somebody else is refused with 403', async () => {
  const dana = await asking({ role: 'member' }, makeKeptTimeOff());
  assert.deepEqual(
    [
      await answered(dana, { action: 'timeOff.approve', id: FIRST_ID }),
      await answered(dana, { action: 'timeOff.ask', off: { person: 'pm-1' } }),
    ],
    [
      [403, { error: 'Only one who may edit time off does this' }],
      [403, { error: 'A person asks for their own time off only' }],
    ],
  );
  assert.deepEqual(await dana.timeOff.all(), [makeKeptTimeOff()]);
});

test('AC7: a client is refused, also one given the right to edit time off', async () => {
  const dana = await asking({ role: 'client', access: { areas: { timeOff: 'edit' }, projects: 'all' } });
  const [status] = await answered(dana, { action: 'timeOff.ask' });
  assert.deepEqual([status, await dana.timeOff.all()], [403, []]);
});

test('AC5: what waits for a colleague’s decision, and a person not on the plan, are not found', async () => {
  const dana = await asking({ role: 'member' }, makeKeptTimeOff({ person: 'pm-1' }));
  assert.deepEqual(
    [
      await answered(dana, { action: 'timeOff.withdraw', id: FIRST_ID }),
      await answered(dana, { action: 'timeOff.ask', off: { person: 'dev-9' } }),
      await opened(dana),
    ],
    [
      [404, { error: `no time off or person ${FIRST_ID} on the chart` }],
      [404, { error: 'no time off or person dev-9 on the chart' }],
      [],
    ],
  );
});

test('a request that changed since it was opened is not decided on', async () => {
  const dana = await asking(DECIDER, keptBy({}, 'timeOff.ask'));
  const [status] = await answered(dana, { action: 'timeOff.approve', id: FIRST_ID, seen: 0 });
  assert.deepEqual([status, (await dana.timeOff.all())[0]?.state], [409, 'asked']);
});

test('days that do not fit are refused with their reason, and a body of another shape as malformed', async () => {
  const dana = await asking();
  assert.deepEqual(await answered(dana, { action: 'timeOff.ask', off: { to: '2026-12-01' } }), [
    422,
    { error: 'the last day cannot be before the first' },
  ]);
  const bodies = [{ id: 'other' }, { seen: -1 }, { off: { from: '2026-02-30' } }, { off: { person: '' } }];
  const answers = await Promise.all(bodies.map((over) => answered(dana, { action: 'timeOff.ask', ...over })));
  assert.deepEqual([answers.map(([status]) => status), await dana.timeOff.all()], [[400, 400, 400, 400], []]);
});
