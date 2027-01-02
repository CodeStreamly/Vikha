// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What of the plan is asked for, in the asker's words, understood against the plan they may see.
 *
 * @remarks
 * The plan given is already narrowed to the asker's rights, so a project, person or task they may not see and one that
 * does not exist are the same to them: not known, in the same words. What is not known keeps nothing, and the rest of
 * the ask still holds.
 *
 * @security one who asks by name - the answer never tells a hidden record from one that does not exist
 */
import {
  filterPlan,
  type GanttPlan,
  type IsoDate,
  type LeftOut,
  type TaskPlaces,
  type PlanFilter,
} from '@vikha/domain';
import { PAYMENTS_NOTE } from './placing.ts';
import { projectNamed } from './projects.ts';
import { RefusedError, without } from './recording.ts';
import type { Built } from './seen.ts';
import { itemCalled } from './taskSaid.ts';

/** A plan's filter as it is asked: a project by its id, its name, its code or a former name in any case, a task's key, one it had too, in any case. */
export interface PlanAsk extends PlanFilter {
  /** The asker's own tasks and procurements, beside those of the people named. */
  readonly mine?: boolean | undefined;
}

/** The filter applied, how much it left out, and what it named that is not known, a sentence each. */
export interface Narrowed {
  readonly applied: PlanFilter;
  readonly leftOut: LeftOut;
  readonly unknown: readonly string[];
}

/** What a part of the ask comes to: the filter it applies, and what it named that is not known. */
type Understood = Pick<Narrowed, 'applied' | 'unknown'>;

/** A problem of one payment: its id comes first. */
const ABOUT_PAYMENT = new RegExp(`^${PAYMENTS_NOTE}([\\w.-]+): `, 'u');

/** Why the asker has no tasks of their own. */
const NOBODY = 'The person asking is not on the plan, so nothing on it is theirs';

/** What can be asked for by a name or a key. */
export type Askable = 'project' | 'person' | 'task' | 'milestone' | 'status' | 'type' | 'priority' | 'label';

/** Why a name asked for keeps nothing: the same words for one that does not exist and one the asker may not see. */
export function notKnown(kind: Askable, asked: string): string {
  return `No ${kind} «${asked}» among those that may be seen`;
}

/** The projects asked for, by their ids. */
function projectsAsked(plan: GanttPlan, asked: readonly string[]): Understood {
  const found = asked.map((one) => projectNamed(plan.projects, one));
  return {
    applied: { projects: found.filter((id) => id !== null) },
    unknown: asked.filter((_, at) => found[at] === null).map((one) => notKnown('project', one)),
  };
}

/** Whose records are asked for: these people, and the asker (null: nobody on the plan) when they ask for their own. */
function peopleAsked(plan: GanttPlan, asked: readonly string[], own: readonly (string | null)[]): Understood {
  const isKnown = (one: string): boolean => plan.people.some(({ id }) => id === one);
  return {
    applied: { people: [...asked.filter(isKnown), ...own.filter((me) => me !== null)] },
    unknown: [
      ...asked.filter((one) => !isKnown(one)).map((one) => notKnown('person', one)),
      ...own.filter((me) => me === null).map(() => NOBODY),
    ],
  };
}

/** The task asked for by a key it has or had, under the one the plan writes. */
function taskAsked(plan: GanttPlan, asked: string): Understood {
  const key = itemCalled(plan.items, asked)?.key;
  return { applied: { task: key ?? asked }, unknown: key === undefined ? [notKnown('task', asked)] : [] };
}

/** The filter the ask means on this plan, asked by this person of it (null: nobody on it), and what is not known. */
function understood(plan: GanttPlan, ask: PlanAsk, me: string | null): Understood {
  const { mine: isMine, projects, people, task, ...rest } = ask;
  const own = isMine === true ? [me] : [];
  const parts: Understood[] = [
    ...(projects === undefined ? [] : [projectsAsked(plan, projects)]),
    ...(people === undefined && own.length === 0 ? [] : [peopleAsked(plan, people ?? [], own)]),
    ...(task === undefined ? [] : [taskAsked(plan, task)]),
  ];
  return {
    applied: parts.reduce<PlanFilter>((all, { applied }) => ({ ...all, ...applied }), rest),
    unknown: parts.flatMap(({ unknown }) => unknown),
  };
}

/** The plan's problems without those of a payment this plan does not hold. */
function notesOf(notes: readonly string[], plan: GanttPlan): string[] {
  const held = new Set([...(plan.payments ?? []), ...(plan.unplaced ?? [])].map(({ id }) => id));
  return notes.filter((note) => {
    const id = ABOUT_PAYMENT.exec(note)?.[1];
    return id === undefined || held.has(id);
  });
}

/** Whether some tasks are asked for: by the task itself, its status or its due day, not by whose or what it is of. */
function isOfTasks({ task, statuses, dueBefore, overdue }: PlanFilter): boolean {
  return overdue === true || [task, statuses, dueBefore].some((asked) => asked !== undefined);
}

/** The plan without the rates offered for the currencies not used yet, a long list nobody asking for tasks needs. */
function withoutOffered({ finance, ...rest }: GanttPlan): GanttPlan {
  return finance === undefined ? rest : { ...rest, finance: without(finance, ['offered', 'offeredFrom']) };
}

/**
 * The plan with only what this person of it (null: nobody on it) asks for on this day, its problems, and what was
 * left out; the hours on a task it does not hold are found by where the task stands.
 *
 * @throws RefusedError when the period asked for ends before it starts.
 */
export function builtAsked(
  built: Built,
  ask: PlanAsk,
  at: { readonly me: string | null; readonly today: IsoDate; readonly places: TaskPlaces },
): Built & { readonly filter: Narrowed } {
  if (ask.from !== undefined && ask.to !== undefined && ask.to < ask.from) {
    throw new RefusedError(`The period ends before it starts: ${ask.from} to ${ask.to}`);
  }
  const { applied, unknown } = understood(built.plan, ask, at.me);
  const { plan: kept, leftOut } = filterPlan(built.plan, applied, at);
  const plan = isOfTasks(applied) ? withoutOffered(kept) : kept;
  return { plan, notes: notesOf(built.notes, plan), filter: { applied, leftOut, unknown } };
}
