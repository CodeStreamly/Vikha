// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rules of a workspace's statuses and types: what is wrong with an entry, what cannot be removed or come to mean
 * something else, where a removed one's tasks may go, and the lists after a change.
 *
 * @remarks
 * Acme's lists are the usual ones with statuses and types of its own. Lumen Works replaced every starting status and
 * most starting types with its own, so nothing there is one a workspace starts with but its types over and under a
 * task. That the rules are the design system's for any lists is held by the server's
 * `test/architecture/work.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  WORK_LEVELS,
  WORK_MEANINGS,
  type WorkEntry,
  type WorkLists,
  type WorkStatus,
  type WorkType,
} from '../src/work.ts';
import {
  meaningStuck,
  removalStuck,
  removalTargets,
  USUAL_WORK,
  workProblem,
  workWith,
  workWithout,
} from '../src/workRules.ts';

/** A status of the workspace's own: «Testing», in review. */
function makeStatus(over: Partial<WorkStatus> = {}): WorkStatus {
  return { id: 's-testing', name: 'Testing', means: 'review', ...over };
}

/** A type of the workspace's own: «Research», a task, through every status. */
function makeType(over: Partial<WorkType> = {}): WorkType {
  return { id: 't-research', name: 'Research', level: 'task', statuses: null, ...over };
}

/** The status with the list it is of. */
function status(over: Partial<WorkStatus> = {}): WorkEntry {
  return { list: 'statuses', entry: makeStatus(over) };
}

/** The type with the list it is of. */
function type(over: Partial<WorkType> = {}): WorkEntry {
  return { list: 'types', entry: makeType(over) };
}

/** Acme's lists: the usual ones, «Testing», and «Research» from To Do through «Testing» to Done. */
function makeAcmeWork(): WorkLists {
  const research = makeType({ statuses: ['todo', 's-testing', 'done'] });
  return workWith(workWith(USUAL_WORK, status()), { list: 'types', entry: research });
}

/** Lumen Works' lists: three statuses of its own, «Shoot» alone on the level of a task, the usual types over and under. */
function makeLumenWork(): WorkLists {
  const [over, sub] = [
    makeType({ id: 'epic', name: null, level: 'over' }),
    makeType({ id: 'subtask', name: null, level: 'sub' }),
  ];
  return {
    statuses: [
      makeStatus({ id: 's-ideas', name: 'Ideas', means: 'backlog' }),
      makeStatus({ id: 's-cut', name: 'In the cut', means: 'progress' }),
      makeStatus({ id: 's-aired', name: 'Aired', means: 'done' }),
    ],
    types: [over, makeType({ id: 't-shoot', name: 'Shoot' }), sub],
  };
}

/** The ids of a list's entries, in its order. */
function ids(list: readonly { readonly id: string }[]): string[] {
  return list.map(({ id }) => id);
}

test('a status means one of eight things and a type stands on one of three levels, in the order they are listed', () => {
  assert.deepEqual(WORK_MEANINGS, ['backlog', 'todo', 'progress', 'review', 'waiting', 'blocked', 'done', 'canceled']);
  assert.deepEqual(WORK_LEVELS, ['over', 'task', 'sub']);
});

test('a workspace starts with six statuses, each meaning what its id says, none named', () => {
  assert.deepEqual(USUAL_WORK.statuses, [
    { id: 'todo', name: null, means: 'todo' },
    { id: 'progress', name: null, means: 'progress' },
    { id: 'review', name: null, means: 'review' },
    { id: 'blocked', name: null, means: 'blocked' },
    { id: 'done', name: null, means: 'done' },
    { id: 'canceled', name: null, means: 'canceled' },
  ]);
});

test('a workspace starts with five types, one over the tasks and one under them, each through every status', () => {
  assert.deepEqual(USUAL_WORK.types, [
    { id: 'epic', name: null, level: 'over', statuses: null },
    { id: 'story', name: null, level: 'task', statuses: null },
    { id: 'task', name: null, level: 'task', statuses: null },
    { id: 'bug', name: null, level: 'task', statuses: null },
    { id: 'subtask', name: null, level: 'sub', statuses: null },
  ]);
});

test('AC1: a status added stands with those that mean the same, its name without the spaces around it', () => {
  const { statuses, types } = workWith(USUAL_WORK, status({ name: ' Testing ' }));
  assert.deepEqual(ids(statuses), ['todo', 'progress', 'review', 's-testing', 'blocked', 'done', 'canceled']);
  assert.deepEqual(statuses[3], { id: 's-testing', name: 'Testing', means: 'review' });
  assert.equal(types.length, 5);
});

test('AC1: statuses of every meaning are listed from the backlog to the canceled ones', () => {
  const added = [status({ id: 's-wait', means: 'waiting' }), status({ id: 's-later', means: 'backlog' })];
  const { statuses } = added.reduce(workWith, USUAL_WORK);
  const shown = ['s-later', 'todo', 'progress', 'review', 's-wait', 'blocked', 'done', 'canceled'];
  assert.deepEqual(ids(statuses), shown);
});

test('AC2: a type added stands on its level with the statuses chosen for it', () => {
  const { types, statuses } = workWith(USUAL_WORK, type({ statuses: ['todo', 'done'] }));
  assert.deepEqual(ids(types), ['epic', 'story', 'task', 'bug', 't-research', 'subtask']);
  assert.deepEqual(types[4], { id: 't-research', name: 'Research', level: 'task', statuses: ['todo', 'done'] });
  assert.equal(statuses.length, 6);
});

test('AC3: a status renamed keeps its id, its place and what it means', () => {
  const { statuses } = workWith(USUAL_WORK, status({ id: 'progress', name: 'Doing', means: 'progress' }));
  assert.deepEqual(ids(statuses), ids(USUAL_WORK.statuses));
  assert.deepEqual(statuses[1], { id: 'progress', name: 'Doing', means: 'progress' });
});

test('AC3: a type renamed to nothing goes back to the name the page gives it', () => {
  const renamed = workWith(USUAL_WORK, type({ id: 'epic', name: 'Milestone', level: 'over' }));
  assert.equal(renamed.types[0]?.name, 'Milestone');
  const back = ['  ', null].map((name) => workWith(renamed, type({ id: 'epic', name, level: 'over' })));
  assert.deepEqual(back, [USUAL_WORK, USUAL_WORK]);
});

test('AC4: a status removed leaves every type that went through it, and its tasks may go to any other', () => {
  const acme = makeAcmeWork();
  assert.deepEqual(removalTargets(acme, status()), ['todo', 'progress', 'review', 'blocked', 'done', 'canceled']);
  const { statuses, types } = workWithout(acme, status());
  assert.deepEqual(statuses, USUAL_WORK.statuses);
  assert.deepEqual(types.find(({ id }) => id === 't-research')?.statuses, ['todo', 'done']);
  assert.equal(types[0]?.statuses, null);
});

test('#821 AC4: the status that takes a removed one’s place stands in every type that went through it, once', () => {
  const through = (statuses: string[]): WorkLists => ({ ...USUAL_WORK, types: [makeType({ statuses })] });
  const [own, both] = [through(['todo', 'own-status', 'done']), through(['todo', 'own-status', 'review', 'done'])];
  assert.deepEqual(
    [own, both].map((work) => workWithout(work, status({ id: 'own-status' }), 'review').types[0]?.statuses),
    [
      ['todo', 'review', 'done'],
      ['todo', 'review', 'done'],
    ],
  );
});

test('AC4: a type removed leaves the rest, and its tasks may go to another type of its level only', () => {
  const acme = makeAcmeWork();
  assert.deepEqual(removalTargets(acme, type()), ['story', 'task', 'bug']);
  assert.deepEqual(removalTargets(acme, type({ id: 'epic', level: 'over' })), []);
  const left = workWithout(acme, type());
  assert.deepEqual([ids(left.types), left.statuses.length], [ids(USUAL_WORK.types), 7]);
});

test('AC5: an entry of the workspace’s own needs a name; one it started with does not', () => {
  assert.deepEqual(workProblem(USUAL_WORK, status({ name: ' ' })), { name: 'empty' });
  assert.deepEqual(workProblem(USUAL_WORK, type({ name: null })), { name: 'empty' });
  assert.deepEqual(workProblem(USUAL_WORK, status({ id: 'todo', name: null })), {});
  assert.deepEqual(workProblem(USUAL_WORK, type({ id: 'todo', name: null })), { name: 'empty' });
});

test('AC5: a name another entry of the same list has is taken, whatever its letters and spaces', () => {
  const acme = makeAcmeWork();
  assert.deepEqual(workProblem(acme, status({ id: 's-new', name: ' TESTING ' })), { name: 'taken' });
  assert.deepEqual(workProblem(acme, type({ id: 'bug', name: 'research' })), { name: 'taken' });
  assert.deepEqual(workProblem(acme, status()), {});
  assert.deepEqual(workProblem(acme, type({ id: 't-new', name: 'Testing' })), {});
});

test('AC5: a name of other letters is not taken, though in capitals the two may be written the same', () => {
  const { statuses, types } = makeAcmeWork();
  const [off, mass] = [makeStatus({ id: 's-off', name: 'iptal' }), makeStatus({ id: 's-mass', name: 'masse' })];
  const held = { statuses: [...statuses, off, mass], types };
  assert.deepEqual(workProblem(held, status({ id: 's-new', name: '\u0130ptal' })), {});
  assert.deepEqual(workProblem(held, status({ id: 's-new', name: 'ma\u00dfe' })), {});
});

test('AC5: a type’s statuses hold one to start with and one to finish with', () => {
  const acme = makeAcmeWork();
  const problemWith = (...statuses: string[]): unknown => workProblem(acme, type({ statuses }));
  assert.deepEqual(problemWith('s-testing', 'done'), { statuses: 'ends' });
  assert.deepEqual(problemWith('todo', 'canceled'), { statuses: 'ends' });
  assert.deepEqual(problemWith('todo', 'done'), {});
  assert.deepEqual(workProblem(acme, type({ name: '', id: 't-new', statuses: [] })), {
    name: 'empty',
    statuses: 'ends',
  });
});

test('AC5: the last status to start or to finish work cannot be removed, nor one a type cannot do without', () => {
  const acme = makeAcmeWork();
  assert.deepEqual(removalStuck(acme, status({ id: 'todo', means: 'todo' })), { why: 'last' });
  assert.deepEqual(removalStuck(acme, status({ id: 'done', means: 'done' })), { why: 'last' });
  const twoStarts = workWith(acme, status({ id: 's-later', name: 'Later', means: 'backlog' }));
  assert.deepEqual(removalStuck(twoStarts, status({ id: 'todo', means: 'todo' })), { why: 'type', type: 't-research' });
  assert.equal(removalStuck(twoStarts, status({ id: 's-later', means: 'backlog' })), null);
  assert.equal(removalStuck(acme, status()), null);
});

test('#821 AC4: a type can do without a status when the one that takes its place does the same', () => {
  const ends = [status({ id: 's-aired', name: 'Aired', means: 'done' }), status({ id: 's-qa', name: 'QA' })];
  const held = ends.reduce(workWith, makeAcmeWork());
  const stuckBy = (instead?: string): unknown =>
    removalStuck(held, status({ id: 'done', name: null, means: 'done' }), instead);
  const stuck = { why: 'type', type: 't-research' };
  assert.deepEqual([stuckBy(), stuckBy('s-qa'), stuckBy('s-aired')], [stuck, stuck, null]);
});

test('AC5: the last type of its level cannot be removed', () => {
  assert.deepEqual(removalStuck(USUAL_WORK, type({ id: 'epic', level: 'over' })), { why: 'last' });
  assert.deepEqual(removalStuck(USUAL_WORK, type({ id: 'subtask', level: 'sub' })), { why: 'last' });
  assert.equal(removalStuck(USUAL_WORK, type({ id: 'bug' })), null);
});

test('AC5: the last status to finish work cannot come to mean something else, nor one a type cannot do without', () => {
  const acme = makeAcmeWork();
  assert.deepEqual(meaningStuck(acme, makeStatus({ id: 'done', means: 'review' })), { why: 'last' });
  assert.equal(meaningStuck(acme, makeStatus({ id: 'todo', means: 'backlog' })), null);
  const twoEnds = workWith(acme, status({ id: 's-aired', name: 'Aired', means: 'done' }));
  assert.deepEqual(meaningStuck(twoEnds, makeStatus({ id: 'done', means: 'review' })), {
    why: 'type',
    type: 't-research',
  });
});

test('#775: lists with no end already do not lock a status that keeps its end, or never was one', () => {
  const endless = { ...makeAcmeWork(), statuses: [makeStatus({ id: 'todo', means: 'todo' }), makeStatus()] };
  const changes = [
    makeStatus({ id: 'todo', means: 'backlog' }),
    makeStatus({ means: 'blocked' }),
    makeStatus({ id: 'gone', means: 'done' }),
  ];
  assert.deepEqual(
    changes.map((change) => meaningStuck(endless, change)),
    [null, null, null],
  );
  assert.deepEqual(meaningStuck(endless, makeStatus({ id: 'todo', means: 'done' })), { why: 'last' });
  const startless = { ...endless, statuses: [makeStatus(), makeStatus({ id: 'review', means: 'review' })] };
  assert.equal(meaningStuck(startless, makeStatus({ means: 'done' })), null);
});

test('a workspace that removed the bug and the story and keeps one type of its own on their level works by it', () => {
  const removed = ['bug', 'story', 'task'].map((id) => type({ id, name: null }));
  const left = removed.reduce((lists, gone) => workWithout(lists, gone), makeAcmeWork());
  assert.deepEqual(ids(left.types), ['epic', 't-research', 'subtask']);
  assert.deepEqual(removalStuck(left, type()), { why: 'last' });
  assert.deepEqual(workProblem(left, type({ id: 't-bug', name: 'Bug' })), {});
  const again = workWith(left, type({ id: 't-bug', name: 'Bug' }));
  assert.deepEqual(ids(again.types), ['epic', 't-research', 't-bug', 'subtask']);
});

test('a workspace whose every starting status was replaced by its own keeps the same rules', () => {
  const lumen = makeLumenWork();
  assert.deepEqual(removalStuck(lumen, status({ id: 's-aired', means: 'done' })), { why: 'last' });
  assert.deepEqual(removalStuck(lumen, status({ id: 's-ideas', means: 'backlog' })), { why: 'last' });
  assert.equal(removalStuck(lumen, status({ id: 's-cut', means: 'progress' })), null);
  assert.deepEqual(removalTargets(lumen, status({ id: 's-cut' })), ['s-ideas', 's-aired']);
  assert.deepEqual(workProblem(lumen, type({ statuses: ['s-ideas', 's-aired'] })), {});
  const { statuses } = workWith(lumen, status());
  assert.deepEqual(ids(statuses), ['s-ideas', 's-cut', 's-testing', 's-aired']);
});
