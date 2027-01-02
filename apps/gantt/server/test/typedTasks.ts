// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The forms of tasks drawn at random, for the test that holds them to the design system's: over lists with entries of a workspace's own. */
import { fc } from '@fast-check/vitest';
import {
  EMPTY_TASK,
  isEstimateFixed,
  USUAL_PRIORITIES,
  USUAL_WORK,
  WORK_LEVELS,
  WORK_MEANINGS,
  workInOrder,
  type TaskDraft,
  type WorkType,
} from '@vikha/domain';
import { USUAL_KEPT, type KeptWork } from '../src/domain/keptWork.ts';
import { draftShown, standingOf, type OwnTask } from '../src/domain/ownTasks.ts';
import { settled } from '../src/domain/settlingTasks.ts';
import { sourcedOwn } from '../src/domain/sourcedOwn.ts';
import { ranked } from '../src/domain/taskPriorities.ts';
import { labelled } from '../src/domain/taskMarks.ts';
import type { SourcedTask } from '../src/domain/tasks.ts';
import { someDay, tenths } from './design.ts';
import { makeChangeMade, makeOwnTask, makeSight, makeTold } from './ownTasks.ts';

/** The design system's words for what is wrong, each with the kind it is here. */
export const WORDS: Readonly<Record<string, string>> = {
  'it.err.title': 'empty',
  'it.err.project': 'empty',
  'it.err.parent': 'empty',
  'it.err.dueBeforeStart': 'beforeStart',
  'it.err.limits': 'beforeNotBefore',
  'err.number': 'number',
  'it.err.self': 'self',
  'it.err.label': 'long',
};

/** The usual lists with «bug» renamed, a type of its own on each level, and a status of its own for each meaning. */
export const LISTS: KeptWork = {
  ...USUAL_KEPT,
  ...workInOrder({
    statuses: [
      ...USUAL_WORK.statuses,
      ...WORK_MEANINGS.map((means) => ({ id: `s-${means}`, name: `Our ${means}`, means })),
    ],
    types: [
      ...USUAL_WORK.types.map((type) => (type.id === 'bug' ? { ...type, name: 'Defect' } : type)),
      ...WORK_LEVELS.map((level) => ({ id: `t-${level}`, name: `Our ${level}`, level, statuses: null })),
    ],
  }),
};

/** Words that may be missing, be nothing but spaces, or have some around them. */
const words = fc.constantFrom(null, '', ' ', ' Pay ', 'Cart');

/** Entries of a list, some of them empty. */
const entries = fc.option(fc.array(fc.constantFrom('', ' Pays ', 'Loads'), { maxLength: 3 }), { nil: null });

/** Labels that may be missing: spellings of the same few words, and one of nothing but spaces. */
export const labels = fc.option(
  fc.array(
    fc.constantFrom(
      'Launch',
      ' launch ',
      'LAUNCH',
      'Client  feedback',
      'client feedback',
      'Caf\u00e9',
      'Cafe\u0301',
      ' ',
    ),
    {
      maxLength: 4,
    },
  ),
  { nil: null },
);

/** The labels of a form as they are typed, some longer than a label may be when asked for. */
function labelsTyped(isWrong: boolean): fc.Arbitrary<string[] | null> {
  const long = fc.constantFrom('x'.repeat(40), ` ${'x'.repeat(41)}`, '\u{1F680}'.repeat(40), '\u{1F680}'.repeat(41));
  return isWrong ? fc.oneof(labels, fc.array(long, { maxLength: 2 })) : labels;
}

/** Hours that may be missing, fewer than none among them when asked for. */
const hours = (least: number): fc.Arbitrary<number | null> =>
  fc.option(
    tenths(20).map((count) => count + least),
    { nil: null },
  );

/** A form as it is typed, of any type and status, where nothing is wrong but what is asked for. */
export function typed(isWrong: boolean): fc.Arbitrary<TaskDraft> {
  const least = isWrong ? -5 : 0;
  return fc.record({
    title: isWrong ? fc.constantFrom('', ' ', 'Pay') : fc.constantFrom(' Pay ', 'Cart'),
    project: isWrong ? fc.constantFrom(null, 'harbor') : fc.constant('harbor'),
    kind: fc.constantFrom(...LISTS.types.map(({ id }) => id)),
    state: fc.constantFrom(...LISTS.statuses.map(({ id }) => id)),
    parent: isWrong ? fc.constantFrom(null, 'K-1', 'K-2') : fc.constantFrom('K-1', 'K-2'),
    blockedNote: words,
    priority: fc.constantFrom(null, ...USUAL_PRIORITIES.priorities.map(({ id }) => id)),
    labels: labelsTyped(isWrong),
    assignee: fc.constantFrom(null, 'dev-1'),
    owner: fc.constantFrom(null, 'pm-1'),
    ...{ start: someDay, due: someDay, notBefore: someDay, notAfter: someDay },
    ...{ estimate: hours(least), remaining: hours(least) },
    ai: fc.constantFrom(null, true as const),
    ...{ description: words, criteria: entries, components: entries },
    repo: fc.constantFrom(null, 'acme/shop'),
    agents: fc.constantFrom(null, false as const),
  });
}

/** The type of this id. */
export const typeOf = (kind: string): WorkType => standingOf(LISTS, { ...EMPTY_TASK, kind, state: 'todo' }).type;

/** A plan of one project kept in Vikha, with these tasks. */
export function planOf(items: readonly SourcedTask['item'][]): object {
  const projects = [{ id: 'harbor', name: 'Harbor', own: true }];
  return { today: '2026-12-03', work: LISTS, projects, people: [], items };
}

/** The task as the chart draws it. */
export function drawn(task: OwnTask): SourcedTask['item'] | undefined {
  return sourcedOwn({ tasks: [makeTold(task)], work: LISTS })[0]?.item;
}

/** The task as kept once its form says this. */
export function kept(task: OwnTask, draft: TaskDraft): OwnTask {
  const asked = labelled(draft, { tasks: [], sight: makeSight(), task });
  const standing = standingOf(LISTS, draft);
  return settled({ ...task, draft: ranked(LISTS, asked, standing.type) }, standing, makeChangeMade());
}

/** Whether the task was cancelled before its work began, with an estimate that has no day yet. */
export function isGivenUp({ draft, estimateAt }: OwnTask): boolean {
  return draft.estimate !== null && estimateAt === null && standingOf(LISTS, draft).status.means === 'canceled';
}

/** Whether the task was held back before its work began, with an estimate that has no day yet. */
export function isHeldBack({ draft, estimateAt }: OwnTask): boolean {
  return draft.estimate !== null && estimateAt === null && standingOf(LISTS, draft).status.means === 'blocked';
}

/** Two forms of one task, one after another: of types on one level, an estimate that is fixed kept, the hours left said. */
export const changed = fc.tuple(typed(false), typed(false)).map(([first, second]) => {
  const before = kept(makeOwnTask('ACME-1'), first);
  const { status, type } = standingOf(LISTS, first);
  const shown = draftShown(before, status);
  const isFixed = isEstimateFixed({ ...shown, estimateAt: before.estimateAt, means: status.means });
  const kind = typeOf(second.kind).level === type.level ? second.kind : first.kind;
  const estimate = isFixed ? shown.estimate : second.estimate;
  return { before, draft: { ...second, kind, estimate, remaining: second.remaining ?? shown.remaining } };
});
