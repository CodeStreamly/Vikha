// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha is checked, kept, drawn and told in its history as the design system's window shows it
 * (`GanttItems`, `GanttWork`), for any form, with types and statuses of a workspace's own among the usual ones.
 *
 * @remarks
 * Five things the design system does are ours otherwise, each left out at one named place here: it still refuses a task
 * blocked with nothing said, it asks for an estimate before work starts, it tells a change of the milestone
 * twice, an estimate of work cancelled before it began never gets its day, begun again or not, and the hours left it
 * works out of that estimate are told in the history as a change of theirs.
 * Nothing is spent on a task of Vikha's own.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { taskProblems, WORK_LEVELS } from '@vikha/domain';
import { z } from 'zod';
import { movedTasks } from '../../src/domain/movedTasks.ts';
import { linesOf } from '../../src/domain/taskLines.ts';
import { crossed, designed } from '../design.ts';
import { makeChangeMade, makeOwnTask } from '../ownTasks.ts';
import { changed, drawn, isGivenUp, kept, LISTS, planOf, typed, typeOf, WORDS } from '../typedTasks.ts';

/** What the design system refuses and Vikha does not. */
const ALLOWED = ['it.err.blockedNote', 'it.err.estimateFirst', 'it.err.estimateSubs'];

/** The form as the design system's window holds it: the words the rules read beside the ids. */
const AS_TYPED = `const W = NS.GanttWork, data = { ...input.plan, byKey: Object.fromEntries(input.plan.items.map((i) => [i.key, i])) };
  const formOf = (draft) => {
    const type = W.baseOf(data.work.types.find((t) => t.id === draft.kind)), isTask = type !== 'epic' && type !== 'subtask';
    return { ...draft, type, ...W.put(data.work, draft.state), epic: isTask ? draft.parent : null, parent: isTask ? null : draft.parent };
  };
  const shown = (item) => ({ ...item, remaining: NS.GanttItems.leftOf(item) });`;

/** What the design system keeps of a task and Vikha draws, the milestone of a task as what it stands under. */
const SHOWN = [
  ...['title', 'type', 'kind', 'kindName', 'state', 'status', 'statusName', 'column', 'cat', 'closed', 'project'],
  ...['blockedNote', 'assignee', 'start', 'due', 'notBefore', 'notAfter', 'estimate', 'estimateAt', 'remaining'],
  ...['blocks', 'ai', 'description', 'criteria', 'repo', 'components', 'agents', 'agentsBy', 'parent', 'owner'],
];

/** A task the design system changed, by what is asked of it here: its type and the lines of its history. */
const CHANGED = z.looseObject({
  type: z.string(),
  history: z.array(z.looseObject({ field: z.string(), to: z.unknown() })),
});

/** These fields of a task as they are compared: one that says nothing is null. */
function shownOf(task: unknown): [string, unknown][] {
  const all = Object.entries(z.record(z.string(), z.unknown()).parse(task));
  return SHOWN.map((name) => {
    const [, value] = all.find(([field]) => field === name) ?? [];
    return [name, value === undefined || value === '' ? null : value];
  });
}

test.prop([typed(true)])('what is wrong with a form is what the design system finds', (draft) => {
  const script = `${AS_TYPED} return Object.entries(NS.GanttItems.check(data, { ...formOf(input.draft), key: 'ACME-1' }));`;
  const theirs = z.array(z.tuple([z.string(), z.string()])).parse(designed(script, { plan: planOf([]), draft }));
  const ours = Object.entries(taskProblems(draft, typeOf(draft.kind).level, 'ACME-1'));
  const expected = theirs.filter(([, word]) => !ALLOWED.includes(word)).map(([field, word]) => [field, WORDS[word]]);
  assert.deepEqual(ours.toSorted(), expected.toSorted());
});

test.prop([typed(false)])('a task made is kept and drawn as the design system draws it', (draft) => {
  const script = `${AS_TYPED} return shown(NS.GanttItems.apply(data, null, formOf(input.draft), { by: 'pm-1', at: '2026-12-03T14:05' }));`;
  const theirs = designed(script, { plan: planOf([]), draft });
  assert.deepEqual(shownOf(crossed(drawn(kept(makeOwnTask('ACME-1'), draft)))), shownOf(theirs));
});

test.prop([changed])(
  'a task changed is kept, drawn and told in its history as the design system does',
  ({ before, draft }) => {
    const script = `${AS_TYPED} const [item] = data.items, isTask = item.type !== 'epic' && item.type !== 'subtask';
    const old = { ...item, epic: isTask ? item.parent : null };
    return shown(NS.GanttItems.apply(data, old, formOf(input.draft), { by: 'pm-1', at: '2026-12-03T14:05', comment: 'agreed' }));`;
    const theirs = CHANGED.parse(designed(script, { plan: planOf([drawn(before) ?? assert.fail()]), draft }));
    const after = kept(before, draft);
    const [was, now] = [before, after].map((task) => ({ task, work: LISTS }));
    assert.ok(was !== undefined && now !== undefined);
    const lines = linesOf(was, now, makeChangeMade({ comment: 'agreed' })).map(({ change }) => change);
    const ours = lines.map(({ field, from, to, by, at, comment }) => ({
      ...{ field, from, to },
      ...{ by, at, comment },
    }));
    const isTwice = ({ field }: { field: string }): boolean => field === 'parent' && theirs.type !== 'subtask';
    const isUntouched = ({ field }: { field: string }): boolean =>
      field === 'remaining' && isGivenUp(after) && after.draft.remaining === null;
    assert.deepEqual(
      [shownOf(crossed(drawn(after))), ours],
      [
        shownOf(theirs),
        theirs.history
          .filter((line) => !isTwice(line) && !isUntouched(line))
          .map((line) => ({ ...line, to: line.to === '' ? null : line.to })),
      ],
    );
  },
);

test('a type is drawn as the design system draws it: a renamed one as itself, one of its own by its level', () => {
  const theirs = designed('return input.types.map(NS.GanttWork.baseOf);', LISTS);
  const types = LISTS.types.map(({ id }) => drawn(makeOwnTask('ACME-1', { kind: id, parent: 'K-1' }))?.type);
  assert.deepEqual(types, theirs);
  assert.deepEqual(
    ['bug', ...WORK_LEVELS.map((level) => `t-${level}`)].map(
      (id) => types[LISTS.types.findIndex((one) => one.id === id)],
    ),
    ['bug', 'epic', 'task', 'subtask'],
  );
});

/** Some of the statuses, one at least. */
const some = fc.subarray(
  LISTS.statuses.map(({ id }) => id),
  { minLength: 1 },
);

test.prop([some, fc.constantFrom(...LISTS.statuses.map(({ id }) => id))])(
  'a task whose type is removed stands where the design system puts it',
  (statuses, state) => {
    const types = LISTS.types.map((type) => (type.id === 't-task' ? { ...type, statuses } : type));
    const before = { ...LISTS, types };
    const task = makeOwnTask('ACME-1', { kind: 'bug', state });
    const script = `const data = { ...input, byKey: {} };
      return NS.GanttWork.remove(data, 'types', 'bug', 't-task').items[0].state;`;
    const theirs = designed(script, { ...planOf([drawn(task) ?? assert.fail()]), work: before });
    const after = { ...before, types: types.filter(({ id }) => id !== 'bug') };
    const { tasks } = movedTasks([task], { before, after, to: 't-task' }, makeChangeMade());
    assert.equal(tasks[0]?.draft.state, theirs);
  },
);
