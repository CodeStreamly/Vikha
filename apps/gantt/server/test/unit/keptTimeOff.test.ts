// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping time off through the use case (#423): judged on the plan as the one asking sees it, at the workspace's own
 * time, over whichever workspace the copy holds.
 *
 * @remarks
 * Dana (`dev-1`) is a member of a team with Pat (`pm-1`), who owns it; now is 14:05 on 9 Dec 2026, the last day of
 * Dana's leave.
 */
import assert from 'node:assert/strict';
import type { TimeOffAction, TimeOffEntry } from '@vikha/domain';
import { test } from 'vitest';
import { heldPeople } from '../../src/application/heldPeople.ts';
import { keepTimeOff, type TimeOffSources } from '../../src/application/keptTimeOff.ts';
import { NotFoundError } from '../../src/application/money.ts';
import { without } from '../../src/domain/recording.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeNewcomer, makeSeedTeam, openCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeEmptyPlan, makePeopleAway } from '../planning.ts';
import { rightsOf } from '../drawnRights.ts';
import { makeKeptTimeOff, makeSentTimeOff, makeTimeOffChange, MemoryTimeOff } from '../timeOff.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { makeRights } from '../rights.ts';
import { askerWith } from '../savers.ts';

/** The workspace's time off, its plan showing what is kept; `told` is called when the plan is told that it changed. */
function makeSources(timeOff: MemoryTimeOff, told: () => void = () => undefined): TimeOffSources {
  const settings = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('pat') });
  const copy = { held: () => makeKeptWorkspace({ settings }), team: async () => teamFrom(makeSeedTeam()) };
  const { people } = makePeopleAway(['dev-1', 'pm-1']);
  const last = async () => ({ plan: makeEmptyPlan({ people, timeOff: [...(await timeOff.all())] }), notes: [] });
  const timeOffKept = (): Promise<void> => {
    told();
    return Promise.resolve();
  };
  return { plans: { last, timeOffKept }, copy, clock: { minute: () => '2026-12-09T14:05' }, timeOff };
}

/** Dana, a member, doing this to the time off with this id (null: it begins). */
function byDana(timeOff: MemoryTimeOff, action: TimeOffAction, id: string | null): Promise<TimeOffEntry> {
  const asker = askerWith(makeRights({ role: 'member', person: 'dev-1' }), makeEmail());
  const who = { asker, change: makeTimeOffChange(action) };
  return keepTimeOff(makeSources(timeOff), { id, seen: 0, off: makeSentTimeOff() }, who);
}

test('AC1 AC6: a member asks today for their own, and takes back days whose last is today', async () => {
  const timeOff = new MemoryTimeOff(makeKeptTimeOff({ id: 'own', state: 'approved', by: 'pm-1' }));
  const [asked, back] = [await byDana(timeOff, 'timeOff.ask', null), await byDana(timeOff, 'timeOff.withdraw', 'own')];
  assert.deepEqual([asked.state, asked.asked], ['asked', '2026-12-09']);
  assert.deepEqual([back.state, back.log?.map(({ at }) => at)], ['withdrawn', ['2026-12-09T14:05']]);
});

test('one who may only take back a colleague’s days, told no history of them, does so and learns no more', async () => {
  const [others, history] = [makeKeptTimeOff({ id: 'other' }), [{ ...makeTimeOffChange('timeOff.add'), at: 'then' }]];
  const timeOff = new MemoryTimeOff(
    others,
    makeKeptTimeOff({ id: 'pats', person: 'pm-1', state: 'approved', log: history }),
  );
  const ground = makeEmptyPlan(makePeopleAway(['dev-1', 'pm-1']));
  const can = { timeOff: { do: ['see', 'delete'], whose: 'all' } } as const;
  const rights = rightsOf(ground, { can, projects: 'all', person: 'dev-1' });
  const who = { asker: askerWith(rights, makeEmail()), change: makeTimeOffChange('timeOff.withdraw') };
  const back = await keepTimeOff(makeSources(timeOff), { id: 'pats', seen: 0, off: makeSentTimeOff() }, who);
  const { id, person, from, to, hours } = makeKeptTimeOff({ id: 'pats', person: 'pm-1' });
  assert.deepEqual(back, { id, person, from, to, hours, note: '', state: 'withdrawn' });
  assert.deepEqual(
    (await timeOff.all()).map(({ state, kind, log }) => [state, kind, log.length]),
    [
      ['asked', 'leave', 0],
      ['withdrawn', 'leave', 2],
    ],
  );
});

test('days the plan tells with no history are changed as they are before its first line, whatever version is sent', async () => {
  const own = makeKeptTimeOff({ id: 'own', state: 'approved', by: 'pm-1' });
  const sources = makeSources(new MemoryTimeOff(own));
  const plan = makeEmptyPlan({ ...makePeopleAway(['dev-1', 'pm-1']), timeOff: [without(own, ['log'])] });
  const told = { ...sources, plans: { ...sources.plans, last: async () => ({ plan, notes: [] }) } };
  const asker = askerWith(makeRights({ role: 'member', person: 'dev-1' }), makeEmail());
  const who = { asker, change: makeTimeOffChange('timeOff.withdraw') };
  const back = await keepTimeOff(told, { id: 'own', seen: 7, off: makeSentTimeOff() }, who);
  assert.equal(back.state, 'withdrawn');
});

test('#427 AC1: the team’s calendar follows each change once it is kept, and none that was refused', async () => {
  const [timeOff, told] = [new MemoryTimeOff(), [] as number[]];
  const sources = makeSources(timeOff, () => told.push(timeOff.kept.size));
  const asker = askerWith(makeRights({ role: 'member', person: 'dev-1' }), makeEmail());
  const asking = { asker, change: makeTimeOffChange('timeOff.ask') };
  await keepTimeOff(sources, { id: null, seen: 0, off: makeSentTimeOff() }, asking);
  const unknown = { id: 'none', seen: 0, off: makeSentTimeOff() };
  await assert.rejects(keepTimeOff(sources, unknown, asking), NotFoundError);
  assert.deepEqual(told, [1]);
});

test('AC5: what a colleague asked for is not found by a member, and neither is what is not kept', async () => {
  const timeOff = new MemoryTimeOff(makeKeptTimeOff({ id: 'pats', person: 'pm-1' }));
  await assert.rejects(byDana(timeOff, 'timeOff.withdraw', 'pats'), new NotFoundError('pats'));
  await assert.rejects(byDana(timeOff, 'timeOff.withdraw', 'none'), new NotFoundError('none'));
});

test('the time off served is of whichever workspace the copy holds at each call', async () => {
  const { copy, timeOff } = await openCopy();
  const held = heldPeople(copy).timeOff;
  await copy.welcome(makeNewcomer());
  const step = { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-09T14:05' };
  const { id } = await held.add({ off: makeKeptTimeOff(), step });
  const moved = await held.move({ id, seen: 1 }, (kept) => ({ off: { ...kept, note: 'Later' }, step }));
  assert.deepEqual([await held.all(), await timeOff.all()], [[moved], [moved]]);
});
