// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who may make, take away and put back which link, and what a refusal tells them.
 *
 * @remarks
 * Dana is «dev-1». Of «Harbor» the first is a milestone, the second hers, the third another's; the fourth is of «Pier»,
 * hers too. The tracker keeps a task of the site and one of the app.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, LinkWrong, RoleRows, TaskLink } from '@vikha/domain';
import { test } from 'vitest';
import type { KeptLink } from '../../src/domain/keptLinks.ts';
import { LinkRefusedError } from '../../src/domain/linkRefusals.ts';
import { LinkTurns } from '../../src/domain/linkTurns.ts';
import type { OwnTask, TasksHeld } from '../../src/domain/ownTasks.ts';
import { savingOver } from '../../src/domain/savingOver.ts';
import { rightsOf } from '../drawnRights.ts';
import { makeFreshIds, makeKeptLink, makeTrackedLink, makeTurns } from '../links.ts';
import { makeHeldTasks, makeOwnTask, makeTaskSaver, NOW } from '../ownTasks.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';

/** What the tasks of the two projects are, and whose. */
const makeKept = (): OwnTask[] => [
  makeOwnTask('ACME-1', { kind: 'epic', title: 'Launch' }),
  makeOwnTask('ACME-2', { assignee: 'dev-1' }, { formerKeys: ['OLD-2'] }),
  makeOwnTask('ACME-3', { assignee: 'pm-1' }),
  makeOwnTask('ACME-4', { assignee: 'dev-1', project: 'pier' }),
];

/** The tasks held, with these links there and a link taken away as `link-9`. */
const makeHeld = (links: readonly KeptLink[] = []): TasksHeld => ({
  ...makeHeldTasks(makeKept()),
  links,
  linkGone: (id) => (id === 'link-9' ? makeKeptLink({ id }) : undefined),
});

/** The plan those tasks are on, with two of the tracker's and the links it keeps. */
function makeAtHand(held: TasksHeld, tracked: TaskLink[]): GanttPlan {
  return makeEmptyPlan({
    projects: ['harbor', 'pier', 'site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    people: ['dev-1', 'pm-1'].map((id) => ({ id, name: id, short: id, norm: 40 })),
    items: [
      ...held.tasks.map(({ key, draft: { kind, project, assignee } }) =>
        makeMilestone({ key, type: kind === 'epic' ? 'epic' : 'task', kind, project, assignee }),
      ),
      makeMilestone({ type: 'task' }),
      makeMilestone({ key: 'AC-2', type: 'task', project: 'app' }),
    ],
    links: [...held.links.map((link) => ({ ...link })), ...tracked],
  });
}

/** Every act on tasks, of everybody's or of one's own. */
const ofTasks = (whose: 'projects' | 'own'): RoleRows => ({
  tasks: { do: ['see', 'create', 'change'], whose },
  plan: { do: ['see'], whose: 'projects' },
});

/** What each role may do, and where. */
const ROLES = {
  all: { can: ofTasks('projects'), projects: ['harbor', 'pier', 'site', 'app'] },
  harbor: { can: ofTasks('projects'), projects: ['harbor', 'site'] },
  own: { can: ofTasks('own'), projects: ['harbor', 'pier', 'site'] },
  reader: { can: { tasks: { do: ['see'], whose: 'projects' } }, projects: ['harbor', 'pier', 'site'] },
} satisfies Readonly<Record<string, { can: RoleRows; projects: string[] }>>;

/** The names of the roles, in the order they are told. */
const ROLE_NAMES = ['all', 'harbor', 'own', 'reader'] as const;

/** The links of a save Dana makes in this role, over these links and those the tracker keeps. */
function turnsAs(role: keyof typeof ROLES, links: readonly KeptLink[] = [], tracked: TaskLink[] = []): LinkTurns {
  const held = makeHeld(links);
  const plan = makeAtHand(held, tracked);
  const viewer = { rights: rightsOf(plan, { ...ROLES[role], person: 'dev-1' }), team: new Set<string>() };
  return makeTurns(held, savingOver(plan, { viewer, by: 'dev-1' }, NOW).saver);
}

/** The links of a save by one who sees the two tasks of this link by their names and dates alone, or whole where this person is on it. */
function turnsByName(link: KeptLink, whole?: string): LinkTurns {
  const tasks = [makeOwnTask('ACME-2', { assignee: 'dev-1' }), makeOwnTask('ACME-3')];
  const held = { ...makeHeldTasks(tasks), links: [link] };
  const saver = makeTaskSaver();
  assert.ok(saver.sight.isSeen('ACME-2') && saver.sight.isSeen('ACME-3'));
  return makeTurns(held, { ...saver, sight: { ...saver.sight, isWhole: ({ assignee }) => assignee === whole } });
}

/** What the turn is refused with: the kind, and all that is told beside the words; null when it is not. */
function refusalOf(turn: () => unknown): readonly [LinkWrong, LinkRefusedError['told']] | null {
  try {
    turn();
    return null;
  } catch (error: unknown) {
    assert.ok(error instanceof LinkRefusedError);
    return [error.kind, error.told];
  }
}

/** The kind alone a link of this kind is refused with in this role; null when it is made. */
const kindOf = (role: keyof typeof ROLES, kind: string, [from, to]: readonly [string, string]): LinkWrong | null =>
  refusalOf(() => turnsAs(role).make({ kind, from, to }))?.[0] ?? null;

test.each([
  [['ACME-2', 'ACME-3'], { all: null, harbor: null, own: null, reader: null }],
  [['ACME-3', 'ACME-2'], { all: null, harbor: null, own: 'forbidden', reader: 'forbidden' }],
  [['ACME-2', 'ACME-4'], { all: null, harbor: 'gone', own: null, reader: null }],
  [['ACME-4', 'ACME-2'], { all: null, harbor: 'gone', own: null, reader: null }],
  [['ACME-2', 'AC-1'], { all: null, harbor: null, own: null, reader: null }],
  [['AC-1', 'ACME-2'], { all: 'tracker', harbor: 'tracker', own: 'forbidden', reader: 'forbidden' }],
  [['ACME-2', 'AC-2'], { all: null, harbor: 'gone', own: 'gone', reader: 'gone' }],
  [['ACME-2', 'ACME-1'], { all: 'gone', harbor: 'gone', own: 'gone', reader: 'gone' }],
  [['ACME-2', 'ACME-2'], { all: 'self', harbor: 'self', own: 'self', reader: 'self' }],
  [['ACME-2', 'NO-1'], { all: 'gone', harbor: 'gone', own: 'gone', reader: 'gone' }],
] as const)('AC6: of %s the first waits by who may change it and sees the other', (ends, told) => {
  assert.deepEqual(Object.fromEntries(ROLE_NAMES.map((role) => [role, kindOf(role, 'startAfterEnd', ends)])), told);
});

test.each([
  [['ACME-2', 'ACME-3'], { all: null, harbor: null, own: null, reader: null }],
  [['ACME-3', 'ACME-2'], { all: null, harbor: null, own: null, reader: null }],
  [['ACME-3', 'AC-1'], { all: null, harbor: null, own: 'forbidden', reader: 'forbidden' }],
  [['AC-1', 'ACME-2'], { all: null, harbor: null, own: null, reader: null }],
  [['ACME-4', 'ACME-2'], { all: null, harbor: 'gone', own: null, reader: null }],
] as const)('AC6: %s are linked by meaning by who may change either and sees both', (ends, told) => {
  assert.deepEqual(Object.fromEntries(ROLE_NAMES.map((role) => [role, kindOf(role, 'related', ends)])), told);
});

test('AC6: a kind Vikha does not bring is gone, and a milestone is named as one links never stand on', () => {
  const made = (kind: string, to: string) => (): unknown => turnsAs('all').make({ kind, from: 'ACME-2', to });
  assert.throws(made('ours', 'ACME-3'), { message: 'One of the two tasks, the link or its kind is not here' });
  const barred = { kind: 'gone', message: 'Links stand between tasks: ACME-1 is a milestone or ongoing work' };
  assert.throws(made('related', 'ACME-1'), barred);
});

test('AC6: a circle is told by its tasks in their order, one closed to who asks unnamed', () => {
  const links = [
    makeKeptLink({ id: 'link-7', from: 'ACME-2', to: 'ACME-4' }),
    makeKeptLink({ id: 'link-8', from: 'ACME-4', to: 'ACME-3' }),
  ];
  const ends = { kind: 'startAfterEnd', from: 'ACME-3', to: 'ACME-2' };
  const found = (['all', 'harbor'] as const).map((role) => refusalOf(() => turnsAs(role, links).make(ends)));
  assert.deepEqual(found, [
    ['circle', { keys: ['ACME-3', 'ACME-2', 'ACME-4'] }],
    ['circle', { keys: ['ACME-3', 'ACME-2', null] }],
  ]);
  const message =
    'This would close a circle: ACME-3 waits for ACME-2, ACME-2 for a task closed to you, a task closed to you for ACME-3';
  assert.throws(() => turnsAs('harbor', links).make(ends), { message });
});

test('AC6: a circle through what the tracker alone keeps is seen too', () => {
  const links = [makeKeptLink({ id: 'link-7', from: 'ACME-2', to: 'AC-1' })];
  const ends = { kind: 'startAfterEnd', from: 'ACME-3', to: 'ACME-2' };
  const tracked = [makeTrackedLink('AC-1', 'ACME-3')];
  assert.deepEqual(
    refusalOf(() => turnsAs('all', links, tracked).make(ends)),
    ['circle', { keys: ['ACME-3', 'ACME-2', 'AC-1'] }],
  );
});

test('AC6: two linked already are told with their link, and with none when whoever asks is not sent it', () => {
  const link = makeKeptLink({ from: 'ACME-2', to: 'ACME-3' });
  const again = { kind: 'endAfterEnd', from: 'ACME-3', to: 'ACME-2' };
  assert.deepEqual(
    refusalOf(() => turnsAs('all', [link]).make(again)),
    ['twice', { link }],
  );
  assert.deepEqual(
    refusalOf(() => turnsByName(link).make(again)),
    ['twice', {}],
  );
  assert.deepEqual(
    refusalOf(() => turnsByName(link, 'dev-1').make(again)),
    ['twice', { link }],
  );
});

test('AC6: a link of two tasks seen by their names alone is not sent, so there is none to take away', () => {
  const link = makeKeptLink({ from: 'ACME-2', to: 'ACME-3' });
  assert.deepEqual(
    refusalOf(() => turnsByName(link).take('link-1')),
    ['gone', {}],
  );
});

test('AC6: which link of a form is refused is told by its place among those to make, or by its id', () => {
  const made = refusalOf(() => turnsAs('all').make({ kind: 'related', from: 'ACME-2', to: 'ACME-2' }, 0));
  const taken = refusalOf(() => turnsAs('all').take('link-5', 'link-5'));
  assert.deepEqual(
    [made, taken],
    [
      ['self', { field: 'links', of: 0 }],
      ['gone', { field: 'links', of: 'link-5' }],
    ],
  );
  const message = 'links.remove «link-5»: One of the two tasks, the link or its kind is not here';
  assert.throws(() => turnsAs('all').take('link-5', 'link-5'), { message });
});

test('AC6: a task or a link the plan still shows, and Vikha keeps no more, is none', () => {
  const ends = { kind: 'startAfterEnd', from: 'ACME-2', to: 'ACME-3' };
  assert.equal(
    refusalOf(() => turnsAs('all', [], [makeKeptLink(ends)]).make(ends)),
    null,
  );
  const held = makeHeld();
  const left = { ...held, tasks: held.tasks.filter(({ key }) => key !== 'ACME-3') };
  const turns = makeTurns(left, { ...makeTaskSaver(), plan: makeAtHand(held, []) });
  assert.equal(refusalOf(() => turns.make(ends))?.[0], 'gone');
});

test.each([
  [
    { from: 'ACME-2', to: 'ACME-3' },
    { all: null, harbor: null, own: null, reader: null },
  ],
  [
    { from: 'ACME-3', to: 'ACME-2' },
    { all: null, harbor: null, own: 'forbidden', reader: 'forbidden' },
  ],
  [
    { from: 'ACME-3', to: 'ACME-2', kind: 'related' },
    { all: null, harbor: null, own: null, reader: null },
  ],
  [
    { from: 'ACME-3', to: 'AC-1', kind: 'related' },
    { all: null, harbor: null, own: 'forbidden', reader: 'forbidden' },
  ],
  [
    { from: 'ACME-2', to: 'ACME-4' },
    { all: null, harbor: 'forbidden', own: null, reader: null },
  ],
  [
    { from: 'ACME-1', to: 'ACME-2' },
    { all: 'forbidden', harbor: 'forbidden', own: 'forbidden', reader: 'forbidden' },
  ],
  [
    { from: 'ACME-4', to: 'AC-2' },
    { all: null, harbor: 'gone', own: 'forbidden', reader: 'forbidden' },
  ],
  [
    { from: 'ACME-2', to: 'ZZ-1' },
    { all: 'gone', harbor: 'gone', own: 'gone', reader: 'gone' },
  ],
])('AC6: the link %o is taken away by who may make it, and is none to who is not sent it', (ends, told) => {
  const take = (role: keyof typeof ROLES): LinkWrong | null =>
    refusalOf(() => turnsAs(role, [makeKeptLink(ends)]).take('link-1'))?.[0] ?? null;
  assert.deepEqual(Object.fromEntries(ROLE_NAMES.map((role) => [role, take(role)])), told);
});

test('AC6: a link of the tracker is not taken away here, and is none to who is not told its id, made of the key of a task closed to them', () => {
  const take = (role: keyof typeof ROLES, ends: readonly [string, string]): unknown =>
    refusalOf(() => turnsAs(role, [], [makeTrackedLink(...ends)]).take(ends.join('>')))?.[0];
  assert.deepEqual(
    [take('all', ['AC-1', 'AC-2']), take('own', ['AC-1', 'AC-2']), take('all', ['AC-9', 'AC-8'])],
    ['tracker', 'gone', 'gone'],
  );
});

test('AC6: a link is put back by who may make it, and one there never was is gone', () => {
  const back = (role: keyof typeof ROLES, id: string, links?: KeptLink[]): unknown =>
    refusalOf(() => turnsAs(role, links).putBack(id))?.[0];
  assert.deepEqual(
    [back('all', 'link-9'), back('own', 'link-9'), back('all', 'link-5')],
    [undefined, 'forbidden', 'gone'],
  );
  assert.equal(back('all', 'link-9', [makeKeptLink({ from: 'ACME-2', to: 'ACME-3' })]), 'twice');
});

test.each([
  ['a milestone by now', 'ACME-3', 'ACME-1'],
  ['the tracker’s', 'AC-1', 'ACME-2'],
])('AC7: a link whose task is %s is made no more, and one there was is put back', (_, from, to) => {
  const gone = makeKeptLink({ id: 'link-9', from, to });
  const held = { ...makeHeld(), linkGone: (id: string) => (id === gone.id ? gone : undefined) };
  const turns = makeTurns(held, { ...makeTaskSaver(), plan: makeAtHand(held, []) });
  assert.notEqual(
    refusalOf(() => turns.make(gone)),
    null,
  );
  assert.deepEqual(turns.putBack('link-9'), gone);
  assert.deepEqual(turns.written().links?.back, ['link-9']);
});

test('AC6: whoever makes a task links it by the right to make it, without one to change it', () => {
  const held = makeHeld();
  const plan = makeAtHand(held, []);
  const can = { tasks: { do: ['see' as const, 'create' as const], whose: 'projects' as const } };
  const viewer = { rights: rightsOf(plan, { can, projects: ['harbor'], person: 'dev-1' }), team: new Set<string>() };
  const { saver } = savingOver(plan, { viewer, by: 'dev-1' }, NOW);
  const written = { about: 'ACME-9', tasks: [makeOwnTask('ACME-9')], lines: [] };
  const turns = new LinkTurns({ held, written, saver, fresh: makeFreshIds() }, null);
  turns.make({ kind: 'startAfterEnd', from: 'ACME-9', to: 'ACME-3' });
  assert.equal(refusalOf(() => turns.make({ kind: 'startAfterEnd', from: 'ACME-3', to: 'ACME-9' }))?.[0], 'forbidden');
  assert.deepEqual(
    turns.written().lines.map(({ key }) => key),
    ['ACME-9', 'ACME-3'],
  );
});
