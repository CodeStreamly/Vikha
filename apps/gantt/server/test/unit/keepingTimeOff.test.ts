// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping time off (#423): who may ask, enter, decide, change and take back, where the time off then stands, and what
 * its history keeps.
 *
 * @remarks
 * Dana (`dev-1`) is a member and Pat (`pm-1`) may edit time off; now is 14:05 on 3 Dec 2026 (`test/timeOff.ts`).
 */
import assert from 'node:assert/strict';
import type { KeptTimeOff, TimeOffAction } from '@vikha/domain';
import { test } from 'vitest';
import { DecisionRefusedError } from '../../src/domain/deciding.ts';
import { isArranging, movedTimeOff, type TimeOffMaking, type TimeOffSent } from '../../src/domain/keepingTimeOff.ts';
import { RefusedError, without } from '../../src/domain/recording.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { makeDeciding, makeKeptTimeOff, makeMaking, makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { only, type Tick } from '../oneRight.ts';
import { makeRights, rightsBy } from '../rights.ts';

/** The time off as kept once approved by Pat. */
function makeApproved(over: Partial<KeptTimeOff> = {}): KeptTimeOff {
  return makeKeptTimeOff({ state: 'approved', by: 'pm-1', ...over });
}

/** Why this change of the time off is refused, with whether for want of the right to it; null when it is taken. */
function refusal(held: KeptTimeOff | null, making: TimeOffMaking, sent = makeSentTimeOff()): [boolean, string] | null {
  try {
    movedTimeOff(held, sent, making);
    return null;
  } catch (error: unknown) {
    assert.ok(error instanceof DecisionRefusedError || error instanceof RefusedError);
    return [error instanceof DecisionRefusedError, error.message];
  }
}

/** What asking for these days is refused with. */
function askedFor(over: Partial<TimeOffSent>): string | undefined {
  return refusal(null, makeMaking('timeOff.ask'), makeSentTimeOff(over))?.[1];
}

/** Whether each action on this time off is refused as one that does not fit where it stands. */
function unfitting(held: KeptTimeOff | null, actions: readonly TimeOffAction[]): boolean[] {
  const sent = makeSentTimeOff({ reason: 'We ship that week' });
  return actions.map((action) => refusal(held, makeDeciding(action), sent)?.[0] === false);
}

/** Every action on time off already kept. */
const ON_KEPT = ['timeOff.approve', 'timeOff.decline', 'timeOff.edit', 'timeOff.withdraw'] as const;

test('AC1: what a person asks for waits, with the day it was asked and nobody deciding yet', () => {
  const { off, step } = movedTimeOff(null, makeSentTimeOff({ note: ' Trip ', reason: 'x' }), makeMaking('timeOff.ask'));
  assert.deepEqual({ id: makeKeptTimeOff().id, log: [], ...off }, makeKeptTimeOff());
  assert.deepEqual([off.state, off.note, off.reason, off.asked, off.by], ['asked', 'Trip', '', '2026-12-03', null]);
  assert.deepEqual(step, { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' });
});

test('AC1: hours are of one day, above zero and at most a whole day of 24, kept to a hundredth', () => {
  const day = { from: '2026-12-07', to: '2026-12-07' };
  const asked = (hours: number): unknown =>
    movedTimeOff(null, makeSentTimeOff({ ...day, hours }), makeMaking('timeOff.ask')).off.hours;
  assert.deepEqual([asked(24), asked(1.234)], [24, 1.23]);
  const range = 'the hours of a day are above zero and at most 24';
  assert.deepEqual(
    [askedFor({ ...day, hours: 0 }), askedFor({ ...day, hours: 24.01 }), askedFor({ hours: 2 })],
    [range, range, 'hours are of one day only'],
  );
});

test('AC1: hours that round to nothing are not taken', () => {
  assert.equal(askedFor({ to: '2026-12-07', hours: 0.001 }), 'the hours of a day are above zero and at most 24');
});

test('AC1: days that end before they start, are without end or carry too long a note are refused', () => {
  assert.deepEqual(
    [
      askedFor({ to: '2026-12-06' }),
      askedFor({ to: '2031-12-11' }),
      askedFor({ note: 'a'.repeat(2001) }),
      askedFor({ to: '2031-12-10' }),
      askedFor({ note: 'a'.repeat(2000) }),
    ],
    [
      'the last day cannot be before the first',
      'time off is five years long at most',
      'the note is up to 2000 characters',
      undefined,
      undefined,
    ],
  );
});

test('AC3: approving takes the days as they were asked for, whatever else is sent, and keeps who decided', () => {
  const sent = makeSentTimeOff({ person: 'pm-1', to: '2026-12-31', note: 'Other' });
  const { off, step } = movedTimeOff(makeKeptTimeOff(), sent, makeDeciding('timeOff.approve'));
  assert.deepEqual({ id: makeKeptTimeOff().id, log: [], ...off }, makeApproved());
  assert.equal('before' in step, false);
});

test('AC3: a decline keeps its reason, and is refused without one', () => {
  const decline = makeDeciding('timeOff.decline');
  const { off } = movedTimeOff(makeKeptTimeOff(), makeSentTimeOff({ reason: ' We ship that week ' }), decline);
  assert.deepEqual([off.state, off.reason, off.by], ['declined', 'We ship that week', 'pm-1']);
  const reasons = [' ', 'a'.repeat(2001)].map((reason) =>
    refusal(makeKeptTimeOff(), decline, makeSentTimeOff({ reason })),
  );
  const said = [false, 'a decline needs its reason (up to 2000 characters)'];
  assert.deepEqual(reasons, [said, said]);
  const longest = 'a'.repeat(2000);
  const kept = movedTimeOff(makeKeptTimeOff(), makeSentTimeOff({ reason: longest }), decline);
  assert.equal(kept.off.reason, longest);
});

test('AC4: one who may edit time off enters it for a person, approved at once by them', () => {
  const { off } = movedTimeOff(null, makeSentTimeOff(), makeDeciding('timeOff.add'));
  assert.deepEqual([off.person, off.state, off.by, off.asked], ['dev-1', 'approved', 'pm-1', '2026-12-03']);
  const owners = makeDeciding('timeOff.add', { rights: OWNERS_RIGHTS });
  assert.deepEqual(refusal(null, owners, makeSentTimeOff({ person: 'dev-9' })), [
    false,
    'who is away is not a person of the plan',
  ]);
});

test('AC6: a change of approved days keeps what they were before it, and who changed them', () => {
  const sent = makeSentTimeOff({ from: '2026-12-08', to: '2026-12-08', hours: 4, kind: 'sick', note: '' });
  const { off, step } = movedTimeOff(makeApproved({ by: 'dev-1' }), sent, makeDeciding('timeOff.edit'));
  assert.deepEqual([off.from, off.to, off.hours, off.kind, off.note], ['2026-12-08', '2026-12-08', 4, 'sick', '']);
  assert.deepEqual([off.state, off.by, off.asked], ['approved', 'pm-1', '2026-12-03']);
  const { from, to, hours, kind, note } = makeApproved();
  assert.deepEqual(step.before, { from, to, hours, kind, note });
});

test('AC6: a change to days that do not fit is refused', () => {
  const sent = makeSentTimeOff({ to: '2026-12-01' });
  assert.deepEqual(refusal(makeApproved(), makeDeciding('timeOff.edit'), sent), [
    false,
    'the last day cannot be before the first',
  ]);
});

test('AC6: a person takes back their own, waiting or approved, until its last day has passed', () => {
  const back = makeMaking('timeOff.withdraw');
  const { off } = movedTimeOff(makeApproved(), makeSentTimeOff(), back);
  assert.deepEqual([off.state, off.by, off.to], ['withdrawn', 'pm-1', '2026-12-09']);
  assert.equal(movedTimeOff(makeKeptTimeOff(), makeSentTimeOff(), back).off.by, null);
  assert.deepEqual(
    [refusal(makeApproved({ to: '2026-12-03' }), back), refusal(makeApproved({ to: '2026-12-02' }), back)],
    [null, [true, 'These days have passed: ask one who may edit time off to change them']],
  );
});

test('AC6: one who may edit time off deletes approved days of anybody, but declines what waits with a reason', () => {
  const back = makeDeciding('timeOff.withdraw');
  assert.equal(movedTimeOff(makeApproved({ to: '2026-12-02' }), makeSentTimeOff(), back).off.state, 'withdrawn');
  assert.deepEqual(
    [refusal(makeKeptTimeOff(), back), refusal(makeKeptTimeOff({ person: 'pm-1' }), back)],
    [[false, 'it waits for a decision: decline it, saying why'], null],
  );
});

test('AC7: a member decides on nothing, enters nothing and asks in nobody else’s name', () => {
  const others = makeKeptTimeOff({ person: 'pm-1' });
  const answers = [
    refusal(makeKeptTimeOff(), makeMaking('timeOff.approve')),
    refusal(makeKeptTimeOff(), makeMaking('timeOff.decline')),
    refusal(makeApproved(), makeMaking('timeOff.edit')),
    refusal(null, makeMaking('timeOff.add')),
  ];
  const own = [true, 'Nobody but the owner decides on their own time off: ask one who may edit time off'];
  assert.deepEqual(answers, [own, own, own, own]);
  const back = refusal(others, makeMaking('timeOff.withdraw'));
  assert.deepEqual(back, [true, 'Only one who may edit time off does this']);
  const inName = [true, 'A person asks for their own time off only'];
  const pats = makeSentTimeOff({ person: 'pm-1' });
  assert.deepEqual(refusal(null, makeMaking('timeOff.ask'), pats), inName);
});

test('one who may enter somebody’s time off asks for it, and it waits with who asked in its history', () => {
  const { off, step } = movedTimeOff(null, makeSentTimeOff({ person: 'dev-1' }), makeDeciding('timeOff.ask'));
  assert.deepEqual(
    [off.person, off.state, off.by, step.action, step.by],
    ['dev-1', 'asked', null, 'timeOff.ask', 'pm-1'],
  );
});

test('what the owner asks for themselves is approved at once, since they decide on their own', () => {
  const rights = makeRights({ role: 'owner', person: 'dev-1' });
  const { off, step } = movedTimeOff(null, makeSentTimeOff(), makeMaking('timeOff.ask', { rights }));
  assert.deepEqual([off.person, off.state, off.by, step.action], ['dev-1', 'approved', 'dev-1', 'timeOff.ask']);
});

test('what the owner asks for another waits, and so does a manager’s own', () => {
  const owner = makeRights({ role: 'owner', person: 'pm-1' });
  const stands = [
    movedTimeOff(null, makeSentTimeOff({ person: 'dev-1' }), makeDeciding('timeOff.ask', { rights: owner })),
    movedTimeOff(null, makeSentTimeOff({ person: 'pm-1' }), makeDeciding('timeOff.ask')),
  ].map(({ off }) => [off.person, off.state, off.by]);
  assert.deepEqual(stands, [
    ['dev-1', 'asked', null],
    ['pm-1', 'asked', null],
  ]);
});

test('deciding on somebody’s time off gives every action on it, changing it a change alone, and deleting it a removal', () => {
  const ground = { projects: [], people: [{ id: 'dev-1' }] };
  const given = (tick: Tick): string[] => {
    const rights = rightsBy(only(tick), ground);
    const actions = ['timeOff.add', ...ON_KEPT] as const;
    return actions.filter((action) => isArranging(rights, action, 'dev-1'));
  };
  assert.deepEqual(
    {
      decide: given('timeOff.decide'),
      change: given('timeOff.change'),
      delete: given('timeOff.delete'),
      others: [...given('timeOff.see'), ...given('timeOff.create'), ...given('people.change')],
    },
    { decide: ['timeOff.add', ...ON_KEPT], change: ['timeOff.edit'], delete: ['timeOff.withdraw'], others: [] },
  );
});

test('AC7: a client does nothing here, whatever rights they were given', () => {
  const client = { rights: makeRights({ role: 'client' }) };
  const said = [true, 'A client asks for no time off here'];
  assert.deepEqual(
    [
      refusal(null, makeMaking('timeOff.ask', client)),
      refusal(makeKeptTimeOff(), makeDeciding('timeOff.approve', client)),
    ],
    [said, said],
  );
});

test('each action fits only where the time off stands', () => {
  assert.deepEqual(unfitting(null, ON_KEPT), [true, true, true, true]);
  assert.deepEqual(unfitting(makeKeptTimeOff(), ON_KEPT), [false, false, true, true]);
  assert.deepEqual(unfitting(makeApproved(), ON_KEPT), [true, true, false, false]);
  assert.deepEqual(unfitting(makeKeptTimeOff({ state: 'declined' }), ON_KEPT), [true, true, true, true]);
  assert.deepEqual(unfitting(makeKeptTimeOff({ state: 'withdrawn' }), ON_KEPT), [true, true, true, true]);
  assert.deepEqual(unfitting(makeApproved(), ['timeOff.add']), [true]);
});

test('a refusal says where the time off stands, or that it is not kept', () => {
  const approve = makeDeciding('timeOff.approve');
  assert.deepEqual(
    [refusal(makeApproved(), approve), refusal(null, approve)],
    [
      [false, 'this time off is approved: that cannot be done to it now'],
      [false, 'this time off is not kept yet'],
    ],
  );
});

test('a change is by a person of the plan and says what it was', () => {
  const [nobody, silent] = [{ by: 'dev-9' }, { summary: ' ' }].map((over) =>
    refusal(null, makeMaking('timeOff.ask', { change: makeTimeOffChange('timeOff.ask', over) }), {
      ...makeSentTimeOff({ person: 'by' in over ? 'dev-9' : 'dev-1' }),
    }),
  );
  assert.deepEqual(
    [nobody, silent],
    [
      [false, 'who enters it is not a person of the plan'],
      [false, 'the change needs its summary (up to 500 characters)'],
    ],
  );
});

test('AC4: time off the calendar brought in is decided on, changed and withdrawn as any other', () => {
  const came = { ...makeTimeOffChange('timeOff.add'), at: '2026-12-01T09:00', kind: 'wasInCalendar' as const };
  const off = (held: KeptTimeOff, making: TimeOffMaking): unknown =>
    movedTimeOff(held, makeSentTimeOff({ note: 'Later' }), making).off;
  const [waiting, standing] = [makeKeptTimeOff({ log: [came] }), makeApproved({ by: null, log: [came] })];
  const kept = without(makeKeptTimeOff(), ['id', 'log']);
  assert.deepEqual(
    [
      off(waiting, makeDeciding('timeOff.approve')),
      off(standing, makeDeciding('timeOff.edit')),
      off(standing, makeMaking('timeOff.withdraw')),
    ],
    [
      { ...kept, state: 'approved', by: 'pm-1' },
      { ...kept, state: 'approved', by: 'pm-1', note: 'Later' },
      { ...kept, state: 'withdrawn', by: null },
    ],
  );
});
