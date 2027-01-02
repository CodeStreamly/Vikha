// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who is sent which link of a plan and which line of a history about one: every role of the plan against every pair of
 * ends a link may have.
 *
 * @remarks
 * Dana (`dev-1`) holds a task of the site, which has Lee's task, an invoice's and a milestone beside it; the app has a
 * task of its own. A key of `ZZ` is one no plan holds.
 */
import assert from 'node:assert/strict';
import { linksIn, waitsOf, type GanttItem, type GanttPlan, type LinkChange, type TaskLink } from '@vikha/domain';
import { test } from 'vitest';
import { without } from '../../src/domain/recording.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { planSeen } from '../../src/domain/seen.ts';
import { rightsOf } from '../drawnRights.ts';
import { makeKeptLink, makeLinkLine, makeTrackedLink } from '../links.ts';
import { makeMoved } from '../ownTasks.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';

/** A task of the site, held by Lee unless said otherwise. */
const makeTask = (key: string, over: Partial<GanttItem> = {}): GanttItem =>
  makeMilestone({ key, type: 'task', assignee: 'dev-9', ...over });

/** What every role is judged over: each kind of task once. */
function makeLinkedPlan(over: Partial<GanttPlan> = {}): GanttPlan {
  return makeEmptyPlan({
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [
      makeTask('OWN-1', { assignee: 'dev-1' }),
      makeTask('LEE-1'),
      makeTask('BILL-1', { invoice: true }),
      makeMilestone({ key: 'DAY-1' }),
      makeTask('APP-1', { project: 'app' }),
    ],
    ...over,
  });
}

/** Every record of a kind on the projects the role is given on. */
const SEEN = { do: ['see' as const], whose: 'projects' as const };

/** What each role that is given on the site alone opens there. */
const ON_SITE = {
  site: { plan: SEEN, tasks: SEEN, payments: SEEN },
  unpaid: { plan: SEEN, tasks: SEEN },
  own: { tasks: { ...SEEN, whose: 'own' as const } },
};

/** The plan as Dana is sent it by each role of it, in this order: the owner's, then those given on the site. */
function sentToEach(plan: GanttPlan): GanttPlan[] {
  const team = new Set<string>();
  const given = [ON_SITE.site, ON_SITE.unpaid, ON_SITE.own].map((can) =>
    rightsOf(plan, { can, projects: ['site'], person: 'dev-1' }),
  );
  return [OWNERS_RIGHTS, ...given].map((rights) => planSeen(plan, { rights, team }));
}

/** The ends of the plan's one link, a closed one as a dash; nothing when it is not there. */
const endsIn = ({ links }: GanttPlan): string =>
  links.map(({ from, to, closed }) => `${from ?? '-'} ${to ?? '-'}${closed === true ? ' closed' : ''}`).join();

test.each([
  ['OWN-1', 'LEE-1', ['OWN-1 LEE-1', 'OWN-1 LEE-1', 'OWN-1 LEE-1', 'OWN-1 - closed']],
  ['OWN-1', 'BILL-1', ['OWN-1 BILL-1', 'OWN-1 BILL-1', 'OWN-1 - closed', 'OWN-1 - closed']],
  ['OWN-1', 'DAY-1', ['OWN-1 DAY-1', 'OWN-1 DAY-1', 'OWN-1 DAY-1', 'OWN-1 DAY-1']],
  ['OWN-1', 'APP-1', ['OWN-1 APP-1', 'OWN-1 - closed', 'OWN-1 - closed', 'OWN-1 - closed']],
  ['LEE-1', 'BILL-1', ['LEE-1 BILL-1', 'LEE-1 BILL-1', 'LEE-1 - closed', '']],
  ['LEE-1', 'DAY-1', ['LEE-1 DAY-1', 'LEE-1 DAY-1', 'LEE-1 DAY-1', '']],
  ['LEE-1', 'APP-1', ['LEE-1 APP-1', 'LEE-1 - closed', 'LEE-1 - closed', '']],
  ['BILL-1', 'DAY-1', ['BILL-1 DAY-1', 'BILL-1 DAY-1', '- DAY-1 closed', '']],
  ['BILL-1', 'APP-1', ['BILL-1 APP-1', 'BILL-1 - closed', '', '']],
  ['DAY-1', 'APP-1', ['DAY-1 APP-1', 'DAY-1 - closed', 'DAY-1 - closed', '']],
])(
  'AC6: a link of %s to %s, whoever keeps it, is sent to each role as far as they are sent its tasks',
  (from, to, told) => {
    const kept = sentToEach(makeLinkedPlan({ links: [makeKeptLink({ from, to })] })).map(endsIn);
    const tracked = sentToEach(makeLinkedPlan({ links: [makeTrackedLink(from, to)] })).map(endsIn);
    assert.deepEqual([kept, tracked], [told, told]);
  },
);

test.each([
  ['OWN-1', ['OWN-1 ZZ-1', 'OWN-1 ZZ-1', 'OWN-1 ZZ-1', 'OWN-1 ZZ-1']],
  ['LEE-1', ['LEE-1 ZZ-1', 'LEE-1 ZZ-1', 'LEE-1 ZZ-1', '']],
  ['BILL-1', ['BILL-1 ZZ-1', 'BILL-1 ZZ-1', '', '']],
  ['DAY-1', ['DAY-1 ZZ-1', 'DAY-1 ZZ-1', 'DAY-1 ZZ-1', '']],
  ['APP-1', ['APP-1 ZZ-1', '', '', '']],
])(
  'AC6: a key no plan holds stays beside %s where the tracker names it, and where Vikha does there is no link',
  (from, told) => {
    const tracked = sentToEach(makeLinkedPlan({ links: [makeTrackedLink(from, 'ZZ-1')] })).map(endsIn);
    const kept = sentToEach(makeLinkedPlan({ links: [makeKeptLink({ from, to: 'ZZ-1' })] })).map(endsIn);
    assert.deepEqual([tracked, kept], [told, ['', '', '', '']]);
  },
);

/** What is sent to one of the site alone of a link of its task to one of the app that stands so, and what Dana's task waits for there. */
function closedBy(link: TaskLink, over: Partial<GanttItem> = {}): readonly [TaskLink | undefined, number] {
  const items = [makeTask('OWN-1', { assignee: 'dev-1' }), makeTask('APP-1', { project: 'app', ...over })];
  const [, sent = makeEmptyPlan()] = sentToEach(makeLinkedPlan({ items, links: [link] }));
  return [sent.links[0], waitsOf(linksIn(sent), 'OWN-1').length];
}

test('AC6: a link with an end closed to its reader says whether it holds by the whole plan, and no key or id made of one', () => {
  const kept = makeKeptLink({ from: 'OWN-1', to: 'APP-1' });
  const closed = { ...kept, to: null, closed: true };
  const done = { status: 'Done', cat: 'done' } as const;
  const tracked = makeTrackedLink('OWN-1', 'APP-1');
  assert.deepEqual(
    [
      closedBy(kept),
      closedBy(kept, done),
      closedBy({ ...kept, kind: 'related' }),
      closedBy(tracked),
      closedBy(makeTrackedLink('APP-1', 'OWN-1'), done),
    ],
    [
      [{ ...closed, open: true }, 1],
      [{ ...closed, open: false }, 0],
      [{ ...closed, kind: 'related', open: false }, 0],
      [{ ...tracked, id: null, to: null, closed: true, open: true }, 1],
      [{ ...tracked, id: null, from: null, to: 'OWN-1', closed: true, open: true }, 0],
    ],
  );
});

/** The line of a link of Dana's task to this one, which stood so last, said with words of its own. */
const makeLine = (to: string, stood: LinkChange['stood']): LinkChange => ({
  ...makeLinkLine({ to, comment: `As ${to}` }),
  ...(stood === undefined ? {} : { stood }),
});

/** What the line says of its other task to each role. */
function saidToEach(line: LinkChange, links: TaskLink[] = []): string[] {
  const [own, ...others] = makeLinkedPlan().items;
  const items = own === undefined ? [] : [{ ...own, history: [line] }, ...others];
  return sentToEach(makeLinkedPlan({ items, links })).map((sent) => {
    const told = sent.items.find(({ key }) => key === 'OWN-1')?.history[0];
    return told?.field === 'link' ? [told.to ?? 'closed', ...(told.known === true ? ['known'] : [])].join(' ') : 'none';
  });
}

test.each([
  ['LEE-1', { type: 'task', project: 'site' }, ['LEE-1', 'LEE-1', 'LEE-1', 'closed']],
  ['BILL-1', { type: 'task', project: 'site' }, ['BILL-1', 'BILL-1', 'closed', 'closed']],
  ['DAY-1', { type: 'epic', project: 'site' }, ['DAY-1', 'DAY-1', 'DAY-1', 'DAY-1']],
  ['APP-1', { type: 'epic', project: 'site' }, ['APP-1', 'closed', 'closed', 'closed']],
  ['ZZ-1', { type: 'task', project: 'site' }, ['ZZ-1 known', 'ZZ-1 known', 'ZZ-1 known', 'closed']],
  ['ZZ-1', { type: 'epic', project: 'site' }, ['ZZ-1 known', 'ZZ-1 known', 'ZZ-1 known', 'ZZ-1 known']],
  ['ZZ-1', { type: 'epic', project: 'app' }, ['ZZ-1 known', 'closed', 'closed', 'closed']],
  ['ZZ-1', { tracker: true }, ['ZZ-1 known', 'ZZ-1 known', 'ZZ-1 known', 'ZZ-1 known']],
  ['ZZ-1', null, ['closed', 'closed', 'closed', 'closed']],
] as const)(
  'AC6: a line of a link to %s, which stood last in %j, names it to each role that may know',
  (to, stood, told) => {
    assert.deepEqual(saidToEach(makeLine(to, stood)), told);
  },
);

test('AC6: a line that kept nothing of a task found nowhere names it where a tracker’s link to a task they are sent does', () => {
  const kept = makeKeptLink({ from: 'OWN-1', to: 'ZZ-3' });
  const ofApp = [makeTrackedLink('APP-1', 'ZZ-2'), makeTrackedLink('ZZ-4', 'APP-1')];
  const links = [makeTrackedLink('ZZ-1', 'DAY-1'), ...ofApp, kept];
  assert.deepEqual(
    ['ZZ-1', 'ZZ-2', 'ZZ-3', 'ZZ-4'].map((key) => saidToEach(makeLine(key, null), links)),
    [
      ['ZZ-1 known', 'ZZ-1 known', 'ZZ-1 known', 'ZZ-1 known'],
      ['ZZ-2 known', 'closed', 'closed', 'closed'],
      ['closed', 'closed', 'closed', 'closed'],
      ['ZZ-4 known', 'closed', 'closed', 'closed'],
    ],
  );
});

test('AC6: a closed line keeps its kind, who and when alone, and where a task stood leaves with no line, the owner’s too', () => {
  const line = makeLine('APP-1', { type: 'task', project: 'app' });
  const items = [makeTask('OWN-1', { assignee: 'dev-1', history: [line] }), makeTask('APP-1', { project: 'app' })];
  const sent = sentToEach(makeLinkedPlan({ items })).map((plan) => plan.items[0]?.history);
  const whole = without(line, ['stood']);
  const closed = { ...without(whole, ['link']), from: null, to: null, closed: true, comment: null };
  assert.deepEqual(sent, [[whole], [closed], [closed], [closed]]);
});

test('AC6: a line that names a task sent by a key it had is told as it was written', () => {
  const [own, lee, ...others] = makeLinkedPlan().items;
  assert.ok(own !== undefined && lee !== undefined);
  const line = makeLine('OLD-1', { type: 'task', project: 'site' });
  const items = [{ ...own, history: [line] }, { ...lee, formerKeys: ['OLD-1'] }, ...others];
  const sent = sentToEach(makeLinkedPlan({ items })).map((plan) => plan.items[0]?.history[0]);
  const whole = without(line, ['stood']);
  assert.deepEqual(sent.slice(0, 3), [whole, whole, whole]);
});

test('AC6: a closed line that never said why says nothing of a reason', () => {
  const line = without(makeLine('APP-1', { type: 'task', project: 'app' }), ['comment']);
  const items = [makeTask('OWN-1', { assignee: 'dev-1', history: [line] }), makeTask('APP-1', { project: 'app' })];
  const [, onSite] = sentToEach(makeLinkedPlan({ items })).map((plan) => plan.items[0]?.history);
  assert.deepEqual(onSite, [{ ...without(line, ['stood', 'link']), from: null, to: null, closed: true }]);
});

test('AC6: a plan cut again keeps what it told and tells no more', () => {
  const items = makeLinkedPlan().items.map((item) =>
    item.key === 'OWN-1'
      ? { ...item, history: ['LEE-1', 'APP-1', 'ZZ-1'].map((to) => makeLine(to, { tracker: true })) }
      : item,
  );
  const links = [makeKeptLink({ from: 'OWN-1', to: 'APP-1' }), makeTrackedLink('APP-1', 'LEE-1')];
  const [, once = makeEmptyPlan()] = sentToEach(makeLinkedPlan({ items, links }));
  const [, twice] = sentToEach(once);
  assert.deepEqual(twice, once);
});

/** What each role is told was said of a move and when the task was made, beside a line to this task. */
function wordsToEach(to: string, over: Partial<Pick<LinkChange, 'by' | 'at'>> = {}): unknown[] {
  const line = { ...makeLine(to, { type: 'task', project: 'app' }), comment: 'Waits for Quayside' };
  const { by, at } = line;
  const made = { by, at, comment: line.comment };
  const moved = { ...makeMoved('todo', 'progress'), ...made, ...over };
  const [own, lee, ...others] = makeLinkedPlan().items;
  assert.ok(own !== undefined && lee !== undefined);
  const items = [{ ...own, history: [moved, line] }, { ...lee, made, history: [moved] }, ...others];
  return sentToEach(makeLinkedPlan({ items })).map((plan) => {
    const [first, second] = ['OWN-1', 'LEE-1'].map((of) => plan.items.find(({ key }) => key === of));
    const [ofOwn, ofLees] = [first, second].map((item) => item?.history.map(({ comment }) => comment));
    return [ofOwn, ofLees, second?.made?.comment];
  });
}

test('AC7: the words of a save that named a closed task are on no line of it, of no task, nor with its making', () => {
  const [words, none] = ['Waits for Quayside', null];
  const whole = [[words, words], [words], words];
  const closed = [[none, none], [none], none];
  assert.deepEqual(wordsToEach('APP-1'), [whole, closed, closed, [[none, none], undefined, undefined]]);
  assert.deepEqual(wordsToEach('DAY-1').slice(0, 3), [whole, whole, whole]);
});

test('AC7: the same words of another save, by somebody else or another minute, stay', () => {
  const others = [{ by: 'dev-2' }, { at: '2026-11-30T09:00' }].map((over) => wordsToEach('APP-1', over)[1]);
  const words = 'Waits for Quayside';
  assert.deepEqual(others, [
    [[words, null], [words], null],
    [[words, null], [words], null],
  ]);
});

test('AC7: a line names a task sent by its name and days alone by the key it has now, and a whole one as it was written', () => {
  const [own, lee, ...others] = makeLinkedPlan().items;
  assert.ok(own !== undefined && lee !== undefined);
  const stood = { type: 'task', project: 'site' } as const;
  const history = [makeLine('OLD-1', stood), makeLinkLine({ side: 'to', from: 'OLD-1', to: null, stood })];
  const items = [
    { ...own, type: 'subtask' as const, parent: 'LEE-1', history },
    { ...lee, formerKeys: ['OLD-1'] },
    ...others,
  ];
  const sent = sentToEach(makeLinkedPlan({ items })).map((plan) =>
    plan.items[0]?.history.map(({ from, to }) => [from, to]),
  );
  const [asWritten, now] = ['OLD-1', 'LEE-1'].map((key) => [
    [null, key],
    [key, null],
  ]);
  assert.deepEqual(sent, [asWritten, asWritten, asWritten, now]);
});
