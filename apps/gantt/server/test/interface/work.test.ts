// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types of the workspace's tasks over HTTP: in the plan of everybody who sees it, as the workspace
 * keeps them, and one of them added, changed or removed by who may change the workspace's settings; each refusal with
 * its status, its field and its kind, and nothing kept.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`), Nadia owning the workspace; the lists are kept in memory.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES, USUAL_WORK, type WorkAsked, type WorkLists, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { withRecords } from '../../src/application/planRecords.ts';
import { listsOf, USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { without } from '../../src/domain/recording.ts';
import { posted, read, toCopy } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { danasClientOver, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeEmptyPlan } from '../planning.ts';
import { makePriorityRemoved } from '../priorities.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { MemoryPayments } from '../support.ts';
import { MemoryWork } from '../memoryWork.ts';
import {
  makeLumenWork,
  makeStatusAdded,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  makeTypeEdited,
  makeTypeRemoved,
  makeWorkStatus,
  statusCalled,
  typeCalled,
} from '../work.ts';

/** The priority a workspace starts with for what goes first. */
const [HIGH] = USUAL_PRIORITIES.priorities;
assert.ok(HIGH !== undefined);

/** The lists of Lumen Works as they are told: its priorities are those one starts with. */
const LUMEN = { ...makeLumenWork(), ...USUAL_PRIORITIES };

/** One who may change the settings and sees every project. */
const SETTING = { role: 'manager', access: { projects: 'all', areas: { settings: 'edit' } } } as const;

/** Dana's client, Dana kept as given, over a workspace that keeps these lists, and their store. */
async function working(
  dana: Partial<WorkspaceMember> = SETTING,
  lists: WorkLists = USUAL_WORK,
): Promise<DanasClient & { readonly work: MemoryWork }> {
  const work = new MemoryWork(lists);
  const last = () => withRecords(makeEmptyPlan(), { payments: new MemoryPayments(), work }, (project) => project);
  return { ...(await danasClientOver(last, dana, { work })), work };
}

/** What Dana is answered to this change, or to a body of another shape. */
async function sent(dana: DanasClient, change: WorkAsked | object, comment: unknown = ''): Promise<[number, unknown]> {
  return read(await dana.fetch(fromDana(posted('/api/workspace/work', { change, comment }))));
}

/** The lists in the plan Dana opens. */
async function opened(dana: DanasClient): Promise<unknown> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  return z.object({ plan: z.object({ work: z.unknown() }) }).parse(answer).plan.work;
}

test('AC1: a status added is answered, kept with its line in the history and in the plan opened next', async () => {
  const dana = await working();
  const [status, answer] = await sent(dana, makeStatusAdded({ name: '  Testing ' }), 'agreed');
  const added = makeWorkStatus({ id: 'new-1' });
  const [todo, progress, review, ...rest] = USUAL_WORK.statuses;
  const lists = { ...USUAL_WORK, ...USUAL_PRIORITIES, statuses: [todo, progress, review, added, ...rest] };
  assert.deepEqual([status, answer, await opened(dana)], [200, { work: lists }, lists]);
  assert.deepEqual(dana.work.lines, [{ by: makeEmail(), comment: 'agreed', summary: 'Added the status «Testing»' }]);
  assert.deepEqual(dana.work.movers, ['dev-1']);
});

test('AC2: a type added goes through the statuses chosen, each once', async () => {
  const dana = await working();
  await sent(dana, makeTypeAdded({ level: 'sub', statuses: ['todo', 'done', 'todo'] }));
  assert.deepEqual(dana.work.lists.types.at(-1), {
    ...{ id: 'new-1', name: 'Research', level: 'sub' },
    statuses: ['todo', 'done'],
  });
});

test('AC3 AC4: an entry is renamed and another removed by who may change the settings', async () => {
  const dana = await working(SETTING, makeLumenWork());
  const [ideas, cut] = dana.work.lists.statuses;
  const shoot = dana.work.lists.types.find(({ id }) => id === 'shoot');
  assert.ok(ideas !== undefined && cut !== undefined && shoot !== undefined);
  const answers = [
    await sent(dana, makeStatusEdited(ideas, { name: 'Pitches' })),
    await sent(dana, makeStatusRemoved(cut, 'ideas')),
    await sent(dana, makeTypeEdited(shoot, { statuses: null })),
    await sent(dana, makeTypeAdded()),
    await sent(dana, makeTypeRemoved({ ...shoot, statuses: null })),
  ];
  assert.deepEqual(
    [answers.map(([status]) => status), dana.work.lines.map(({ summary }) => summary)],
    [
      [200, 200, 200, 200, 200],
      [
        'Renamed the status «Ideas» to «Pitches»',
        'Removed the status «In the cut»; its tasks go to «Pitches»',
        'Changed the type «Shoot»: its tasks go through every status now',
        'Added the type «Research»',
        'Removed the type «Shoot»',
      ],
    ],
  );
});

test('AC5: what work could not go on after is refused with its field and kind, and nothing is kept', async () => {
  const dana = await working(SETTING, makeLumenWork());
  const [ideas] = dana.work.lists.statuses;
  assert.ok(ideas !== undefined);
  const [named, last] = [await sent(dana, makeStatusAdded({ name: ' ' })), await sent(dana, makeStatusRemoved(ideas))];
  const words = 'It is the last one: tasks need a status to start with, one to finish with, and a type on every level';
  assert.deepEqual(
    [named, last],
    [
      [422, { error: 'It needs a name', field: 'name', kind: 'empty', type: null }],
      [422, { error: words, field: 'id', kind: 'last', type: null }],
    ],
  );
  assert.deepEqual([listsOf(dana.work.lists), dana.work.lines], [LUMEN, []]);
});

test('AC5: a name spelt with other letters of the same look is taken, and its length is that of the name kept', async () => {
  const dana = await working();
  const [composed, apart] = ['Caf\u00e9', 'Cafe\u0301'];
  await sent(dana, makeStatusAdded({ name: composed }));
  const [status, answer] = await sent(dana, makeStatusAdded({ name: apart }));
  assert.equal(status, 422);
  assert.partialDeepStrictEqual(answer, { field: 'name', kind: 'taken' });
  const [long] = await sent(dana, makeStatusAdded({ name: 'e\u0301'.repeat(40) }));
  assert.deepEqual([long, dana.work.lines.length], [200, 2]);
});

test('an entry saved as it is held is answered with the lists, and leaves no line', async () => {
  const dana = await working(SETTING, makeLumenWork());
  const [ideas] = dana.work.lists.statuses;
  assert.ok(ideas !== undefined);
  const answer = await sent(dana, makeStatusEdited(ideas, {}));
  assert.deepEqual([answer, dana.work.lines], [[200, { work: LUMEN }], []]);
});

test('AC5: a status a type could not do without is refused with the type', async () => {
  const lumen = makeLumenWork();
  const spare = makeWorkStatus({ id: 'spare', name: 'Spare', means: 'todo' });
  const dana = await working(SETTING, { ...lumen, statuses: [...lumen.statuses, spare] });
  const [ideas] = lumen.statuses;
  assert.ok(ideas !== undefined);
  const [status, answer] = await sent(dana, makeStatusRemoved(ideas));
  assert.equal(status, 422);
  assert.partialDeepStrictEqual(answer, { field: 'id', kind: 'type', type: 'shoot' });
});

test('AC5: a meaning work or a type could not do without is refused at the meaning, with its kind and the type', async () => {
  const lumen = makeLumenWork();
  const spare = makeWorkStatus({ id: 'spare', name: 'Spare', means: 'todo' });
  const [alone, beside] = [
    await working(SETTING, lumen),
    await working(SETTING, { ...lumen, statuses: [...lumen.statuses, spare] }),
  ];
  const [ideas] = lumen.statuses;
  assert.ok(ideas !== undefined);
  const change = makeStatusEdited(ideas, { means: 'review' });
  const last = 'It is the last one: tasks need a status to start with, one to finish with, and a type on every level';
  const type = 'A type goes through it and could not start or finish without it';
  assert.deepEqual(
    [await sent(alone, change), await sent(beside, change), alone.work.lines, beside.work.lines],
    [
      [422, { error: last, field: 'means', kind: 'last', type: null }],
      [422, { error: type, field: 'means', kind: 'type', type: 'shoot' }],
      ...[[], []],
    ],
  );
});

test('a change of an entry somebody changed or removed meanwhile is refused with what it is now', async () => {
  const dana = await working();
  const [todo] = USUAL_WORK.statuses;
  const changed = await sent(dana, makeStatusEdited(makeWorkStatus({ id: 'todo' }), { name: 'QA' }));
  const gone = await sent(dana, makeStatusRemoved(makeWorkStatus({ id: 'gone' }), 'todo'));
  const again = 'since you opened it. Look at it again, then make your change.';
  assert.deepEqual(
    [changed, gone, dana.work.lines],
    [
      [409, { error: `This changed ${again}`, conflict: true, now: todo }],
      [409, { error: `This was removed ${again}`, conflict: true, now: null }],
      [],
    ],
  );
});

test('AC7: one who may not change the settings sees the lists, and their change is refused with nothing changed', async () => {
  const dana = await working({ role: 'manager' }, makeLumenWork());
  const answer = await sent(dana, makeStatusAdded());
  assert.deepEqual(
    [answer, await opened(dana), dana.work.lines],
    [[403, { error: 'You may not edit the settings of this workspace', kind: 'elsewhere' }], LUMEN, []],
  );
});

test('AC7: one limited to some projects may not change what every project works by', async () => {
  const access = { projects: ['website'], areas: { settings: 'edit' } } as const;
  const dana = await working({ role: 'manager', access }, makeLumenWork());
  const answer = await sent(dana, makeStatusAdded());
  assert.deepEqual(
    [answer, await opened(dana), listsOf(dana.work.lists), dana.work.lines],
    [
      [403, { error: "Only a person who sees every project changes the workspace's settings", kind: 'elsewhere' }],
      ...[LUMEN, LUMEN, []],
    ],
  );
});

test('nobody who has not entered changes the lists, whatever they send', async () => {
  const work = new MemoryWork();
  const { app } = await makeSignedInApp(makeEmail(), undefined, { swapped: { signIn: null, work } });
  const answer = await app.fetch(posted('/api/workspace/work', { change: 'nothing' }));
  assert.deepEqual([answer.status, await answer.json(), work.lines], [401, { error: 'Enter first' }, []]);
});

test('a change of another shape is refused before anything is read', async () => {
  const dana = await working();
  const status = makeWorkStatus();
  const bodies: object[] = [
    makeStatusAdded({ name: 'x'.repeat(41) }),
    { ...makeStatusAdded(), entry: { name: 'Testing', means: 'nosuch' } },
    { ...makeStatusAdded(), entry: { ...status, id: 'mine' } },
    { ...makeTypeAdded(), entry: { name: 'Research', statuses: null } },
    { ...makeTypeAdded(), list: 'statuses' },
    makeTypeAdded({ statuses: [''] }),
    makeTypeAdded({ statuses: ['x'.repeat(65)] }),
    makeTypeAdded({ statuses: Array.from({ length: 201 }, () => 'todo') }),
    { action: 'work.edit', list: 'statuses', entry: { name: 'QA', means: 'review' } },
    { action: 'work.remove', list: 'statuses', was: status },
    { action: 'work.replace', list: 'statuses', was: status, to: null },
  ];
  const answers = [
    ...(await Promise.all(bodies.map((body) => sent(dana, body)))),
    await sent(dana, makeStatusAdded(), 7),
  ];
  assert.deepEqual([answers.map(([code]) => code), dana.work.lines], [Array.from(answers, () => 400), []]);
});

test.each<[string, object]>([
  ['a status', makeStatusRemoved(statusCalled(USUAL_WORK, 'review'), 'progress')],
  ['a type', makeTypeRemoved(typeCalled(USUAL_WORK, 'bug'), 'task')],
  ['a priority', makePriorityRemoved({ was: HIGH, to: 'low' })],
])(
  '#821 AC6: %s removed with no word of what was read is refused, nothing guessed of it and nothing kept',
  async (_, asked) => {
    const dana = await working();
    const [status] = await sent(dana, without({ was: null, ...asked }, ['was']));
    assert.deepEqual([status, dana.work.lists, dana.work.lines], [400, USUAL_KEPT, []]);
    const [said] = await sent(dana, asked);
    assert.deepEqual([said, dana.work.lines.length], [200, 1]);
  },
);

test('a name of forty letters, a type of two hundred statuses named and a reason of two thousand letters are taken', async () => {
  const dana = await working();
  const statuses = Array.from({ length: 200 }, (_, at) => (at === 0 ? 'todo' : 'done'));
  const [named, chosen] = [
    await sent(dana, makeStatusAdded({ name: 'x'.repeat(40) }), 'y'.repeat(2000)),
    await sent(dana, makeTypeAdded({ statuses })),
  ];
  const [long] = await sent(dana, makeStatusAdded({ name: 'Other' }), 'y'.repeat(2001));
  assert.deepEqual([named[0], chosen[0], long], [200, 200, 400]);
});
