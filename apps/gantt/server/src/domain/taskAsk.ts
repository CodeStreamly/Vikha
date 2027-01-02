// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which tasks are asked for by what they are, in the asker's words, understood against the plan they may see.
 *
 * @remarks
 * Any of the values of one filter will do, and all the filters must hold. A status or a type is the workspace's own, a
 * task read from a tracker standing in the nearest; one no entry of the workspace is called by is the chart's word. A
 * priority is the workspace's own too, a task read from a tracker having none. A milestone's title and a person's name are
 * compared as labels are, every sign counting: «1.10» and «11.0» are two. What is not known keeps no task and is told.
 *
 * @security one who asks by name - the answer never tells a hidden record from one that does not exist
 */
import {
  commonSpelling,
  USUAL_WORK,
  type GanttItem,
  type GanttPlan,
  type WorkEntry,
  type WorkLists,
} from '@vikha/domain';
import { answersTo, type Entry } from './entriesSaid.ts';
import { notKnown, type Askable } from './planAsk.ts';
import { isSameName } from './projectNames.ts';
import { projectNamed } from './projects.ts';
import { itemCalled } from './taskSaid.ts';
import { isWaitingOnNothing, waitsOnIn } from './taskWaits.ts';
import { isOf, standsIn } from './workCounts.ts';

/** The values of one filter, any of which will do. */
type Any = readonly string[] | undefined;

/**
 * The filters by what a task is.
 *
 * @remarks
 * A project is said by its id, its name, its code or a former name; a status, a type and a priority by the id or the
 * name; a milestone the tasks are under by a key it has or had, or its title; who does them by the id or the name.
 */
type Filtered = 'projects' | 'statuses' | 'types' | 'priorities' | 'labels' | 'epics' | 'people';

/** What tasks are asked for: by words, by what they are, or both; what is left out asks for nothing. */
export interface TaskAsk extends Readonly<Partial<Record<Filtered, Any>>> {
  /** Words that must all be in a task. */
  readonly words?: string | undefined;
  /** Only tasks nothing holds up. */
  readonly waitsOnNothing?: boolean | undefined;
}

/** Whether a task is one of those asked for. */
type Test = (item: GanttItem) => boolean;

/** The tasks asked for by what they are, and what the ask named that is not known, a sentence each. */
interface Understood {
  readonly isAsked: Test;
  readonly unknown: readonly string[];
}

/** The tasks a value of a filter means; null for one not known. */
type Meaning = (said: string) => Test | null;

/** One filter: what its values are called, the values asked for, and what each means. */
interface Filter {
  readonly kind: Askable;
  readonly asked: Any;
  /** Asked for once, and only when the filter is used: what it compares the values with is made ready for them all. */
  readonly meaning: () => Meaning;
}

/** One of the workspace's two lists: its entries, the one a task is in, and the chart's word for that. */
interface Listed {
  readonly entries: readonly WorkEntry['entry'][];
  readonly entryOf: (item: GanttItem) => WorkEntry['entry'] | undefined;
  readonly wordOf: (item: GanttItem) => string;
}

/** The tasks that say one of these here; null when there are none of these. */
function saying(these: readonly string[], here: (item: GanttItem) => string | null | undefined): Test | null {
  const meant = new Set<string | null | undefined>(these);
  return meant.size === 0 ? null : (item) => meant.has(here(item));
}

/** Those of these called so, each name they have made ready to be compared once however many names are asked for. */
function byName<One>(all: readonly One[], namesOf: (one: One) => Iterable<string>): (said: string) => ReadonlySet<One> {
  const names = all.flatMap((one) => [...namesOf(one)].map((name) => ({ one, name: commonSpelling(name) })));
  const called = Map.groupBy(names, ({ name }) => name);
  return (said) => new Set(called.get(commonSpelling(said))?.map(({ one }) => one));
}

/** The tasks of the project said. */
function ofProject({ projects }: GanttPlan): Meaning {
  return (said) => {
    const id = projectNamed(projects, said);
    return saying(id === null ? [] : [id], ({ project }) => project);
  };
}

/** The tasks of the person said: of the one whose id it is, else of everybody of that name. */
function ofPerson({ people }: GanttPlan): Meaning {
  const named = byName(people, ({ name }) => [name]);
  return (said) => {
    const byId = people.filter(({ id }) => id === said);
    const found = byId.length > 0 ? byId : [...named(said)];
    return saying(
      found.map(({ id }) => id),
      ({ assignee }) => assignee,
    );
  };
}

/** The tasks in the entries of the list of this name or id, else those the chart's word said is for. */
function inList(items: readonly GanttItem[], { entries, entryOf, wordOf }: Listed): Meaning {
  const words = [...new Set(items.map(wordOf))];
  return (said) => {
    const called = entries.filter((entry) => answersTo(entry, said)).map(({ id }) => id);
    return (
      saying(called, (item) => entryOf(item)?.id) ??
      saying(
        words.filter((word) => isSameName(word, said)),
        wordOf,
      )
    );
  };
}

/** The workspace's statuses, as a task stands in one. */
function statusesOf(work: WorkLists): Listed {
  return { entries: work.statuses, entryOf: (item) => standsIn(work, item), wordOf: ({ status }) => status };
}

/** The workspace's types, as a task is of one. */
function typesOf(work: WorkLists): Listed {
  return { entries: work.types, entryOf: (item) => isOf(work, item), wordOf: ({ type }) => type };
}

/** The tasks of the priority said: one of the workspace's list or, for one who is not sent it, one that a task they see has. */
function ofPriority({ items, work }: GanttPlan): Meaning {
  const had = new Map<string, Entry>();
  for (const { priority = null, priorityName: name = null } of items) {
    if (priority !== null) had.set(priority, { id: priority, name });
  }
  const entries = [...(work?.priorities ?? []), ...had.values()];
  return (said) =>
    saying(
      entries.filter((entry) => answersTo(entry, said)).map(({ id }) => id),
      ({ priority }) => priority,
    );
}

/** The tasks with the label said. */
function withLabel({ items }: GanttPlan): Meaning {
  const labelled = byName(items, ({ labels }) => new Set(labels));
  return (said) => {
    const found = labelled(said);
    return found.size === 0 ? null : (item) => found.has(item);
  };
}

/** The tasks under the milestone said, by a key it has or had, or under every one of that title. */
function underEpic({ items }: GanttPlan): Meaning {
  const epics = items.filter(({ type }) => type === 'epic');
  const titled = byName(epics, ({ title }) => [title]);
  return (said) => {
    const byKey = itemCalled(epics, said.trim());
    const found = byKey === undefined ? [...titled(said)] : [byKey];
    return saying(
      found.map(({ key }) => key),
      ({ epic }) => epic,
    );
  };
}

/** The filter over the values asked for, any of which will do. */
function applied({ kind, asked, meaning }: Filter): Understood {
  if (asked === undefined) return { isAsked: () => true, unknown: [] };
  const meant = meaning();
  const values = asked.map((said) => ({ said, test: meant(said) }));
  return {
    isAsked: (item) => values.some(({ test }) => test?.(item) === true),
    unknown: values.filter(({ test }) => test === null).map(({ said }) => notKnown(kind, said)),
  };
}

/** The tasks asked for by what they are, over the plan the asker may see. */
export function tasksAsked(plan: GanttPlan, ask: TaskAsk): Understood {
  const { items, work = USUAL_WORK } = plan;
  const filters: readonly Filter[] = [
    { kind: 'project', asked: ask.projects, meaning: () => ofProject(plan) },
    { kind: 'status', asked: ask.statuses, meaning: () => inList(items, statusesOf(work)) },
    { kind: 'type', asked: ask.types, meaning: () => inList(items, typesOf(work)) },
    { kind: 'priority', asked: ask.priorities, meaning: () => ofPriority(plan) },
    { kind: 'label', asked: ask.labels, meaning: () => withLabel(plan) },
    { kind: 'milestone', asked: ask.epics, meaning: () => underEpic(plan) },
    { kind: 'person', asked: ask.people, meaning: () => ofPerson(plan) },
  ];
  const parts = filters.map(applied);
  const waitsOn = waitsOnIn(plan);
  const isFree: Test = (item) => ask.waitsOnNothing !== true || isWaitingOnNothing(item, waitsOn(item));
  return {
    isAsked: (item) => isFree(item) && parts.every(({ isAsked }) => isAsked(item)),
    unknown: parts.flatMap(({ unknown }) => unknown),
  };
}
