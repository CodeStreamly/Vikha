// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha is checked, kept, drawn and told in its history as the design system's window shows it
 * (`GanttItems`, `GanttWork`), for any form, with types and statuses of a workspace's own among the usual ones.
 *
 * @remarks
 * Three things are ours otherwise, each left out at one named place here: the design system tells a change of the milestone
 * twice, of work cancelled before it began it takes the hours left for the whole estimate, where we say that there were
 * none, and it fixes the estimate of work held back before it began, which ours does not.
 * Nothing is spent on a task of Vikha's own.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { labelsInUse, labelsKept, taskProblems, WORK_LEVELS } from '@vikha/domain';
import { z } from 'zod';
import { movedTasks } from '../../src/domain/movedTasks.ts';
import type { OwnTask } from '../../src/domain/ownTasks.ts';
import { linesOf } from '../../src/domain/taskLines.ts';
import { crossed, designed, tenths } from '../design.ts';
import { makeChangeMade, makeHarborDraft, makeOwnTask } from '../ownTasks.ts';
import {
  changed,
  drawn,
  isGivenUp,
  isHeldBack,
  kept,
  labels,
  LISTS,
  planOf,
  typed,
  typeOf,
  WORDS,
} from '../typedTasks.ts';

/** The form as the design system's window holds it: the words the rules read beside the ids. */
const AS_TYPED = `const W = NS.GanttWork, data = { ...input.plan, byKey: Object.fromEntries(input.plan.items.map((i) => [i.key, i])) };
  const formOf = (draft) => {
    const type = W.baseOf(data.work.types.find((t) => t.id === draft.kind)), isTask = type !== 'epic' && type !== 'subtask';
    return { ...draft, type, ...W.put(data.work, draft.state), epic: isTask ? draft.parent : null, parent: isTask ? null : draft.parent };
  };
  const shown = (item) => ({ ...item, remaining: NS.GanttItems.leftOf(data, item) });`;

/** What the design system keeps of a task and Vikha draws, the milestone of a task as what it stands under. */
const SHOWN = [
  ...['title', 'type', 'kind', 'kindName', 'state', 'status', 'statusName', 'column', 'cat', 'closed', 'project'],
  ...['blockedNote', 'priority', 'labels', 'assignee', 'start', 'due', 'notBefore', 'notAfter'],
  ...['estimate', 'estimateAt', 'remaining'],
  ...['ai', 'description', 'criteria', 'repo', 'components', 'agents', 'agentsBy', 'parent', 'owner'],
];

/** What a fixed estimate decides. */
const HOURS = ['estimate', 'estimateAt', 'remaining'];

/** What of a task is compared, for it as it was and as it is: nothing of its hours where it was held back before it began. */
function comparedOf(...tasks: OwnTask[]): string[] {
  return tasks.some(isHeldBack) ? SHOWN.filter((name) => !HOURS.includes(name)) : SHOWN;
}

/** A task the design system changed, by what is asked of it here: its type and the lines of its history. */
const CHANGED = z.looseObject({
  type: z.string(),
  history: z.array(z.looseObject({ field: z.string(), to: z.unknown() })),
});

/** These fields of a task as they are compared: one that says nothing is null. */
function shownOf(task: unknown, names: readonly string[]): [string, unknown][] {
  const all = Object.entries(z.record(z.string(), z.unknown()).parse(task));
  return names.map((name) => {
    const [, value] = all.find(([field]) => field === name) ?? [];
    return [name, value === undefined || value === '' ? null : value];
  });
}

test.prop([typed(true)])('what is wrong with a form is what the design system finds', (draft) => {
  const script = `${AS_TYPED} const v = { ...formOf(input.draft), key: 'ACME-1' }, G = NS.GanttLabels;
    const isOver = G.takes(v.type) && (v.labels || []).some((word) => G.over(word) > 0);
    return Object.entries({ ...NS.GanttItems.check(data, v), ...(isOver ? { labels: 'it.err.label' } : {}) });`;
  const theirs = z.array(z.tuple([z.string(), z.string()])).parse(designed(script, { plan: planOf([]), draft }));
  const ours = Object.entries(taskProblems(draft, typeOf(draft.kind).level));
  const expected = theirs.map(([field, word]) => [field, WORDS[word]]);
  assert.deepEqual(ours.toSorted(), expected.toSorted());
});

test.prop([typed(false)])('a task made is kept and drawn as the design system draws it', (draft) => {
  const script = `${AS_TYPED} return shown(NS.GanttItems.apply(data, null, formOf(input.draft), { by: 'pm-1', at: '2026-12-03T14:05' }));`;
  const theirs = designed(script, { plan: planOf([]), draft });
  const made = kept(makeOwnTask('ACME-1'), draft);
  const names = comparedOf(made);
  assert.deepEqual(shownOf(crossed(drawn(made)), names), shownOf(theirs, names));
});

/** A sub-task nobody estimated, then the same begun with this estimate and these hours said to be left. */
const begun = fc
  .record({
    state: fc.constantFrom('s-progress', 's-review', 's-blocked', 's-done'),
    estimate: tenths(20),
    remaining: fc.constantFrom(null, 3),
  })
  .map((said) => {
    const form = makeHarborDraft({ kind: 'subtask', parent: 'K-1' });
    return { before: kept(makeOwnTask('ACME-1'), form), draft: { ...form, ...said } };
  });

test.prop([fc.oneof(changed, begun)])(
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
    const isTwice = ({ field }: { field: string }): boolean => field === 'parent' && theirs.type !== 'subtask';
    const names = comparedOf(before, after);
    const isUntold = ({ field }: { field: string }): boolean =>
      (field === 'remaining' && isGivenUp(before)) || (HOURS.includes(field) && !names.includes(field));
    const told = theirs.history.filter((line) => !isTwice(line) && !isUntold(line));
    const ours = lines.filter((line) => !isUntold(line));
    assert.deepEqual(
      [shownOf(crossed(drawn(after)), names), crossed(ours)],
      [shownOf(theirs, names), told.map((line) => ({ ...line, to: line.to === '' ? null : line.to }))],
    );
  },
);

/** The labels of a task as they are kept. */
const saved = labels.map((words) => labelsKept(words));

test.prop([saved, labels, fc.array(saved, { maxLength: 3 })])(
  '#492 AC2: the labels saved are those the design system saves, in the spelling in use on the other tasks',
  (had, said, others) => {
    const items = [had, ...others].map((words, at) => drawn(makeOwnTask(`ACME-${String(at + 1)}`, { labels: words })));
    const script = `const G = NS.GanttLabels, data = { ...input.plan, byKey: {} };
      const now = G.settle(data, input.said || [], data.items[0]), { added, removed } = G.diff(input.had || [], now);
      const list = added.length || removed.length ? now : input.had || [];
      return list.length ? list : null;`;
    const theirs = designed(script, { plan: planOf(items.filter((item) => item !== undefined)), had, said });
    assert.deepEqual(labelsKept(said, { had, inUse: labelsInUse(others) }), theirs);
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
