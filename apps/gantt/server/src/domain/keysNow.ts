// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What is kept of a task by a key it had, read by the key it has now: the milestone and the task a payment is for, the
 * problems said not to be ones, and the marks.
 *
 * @remarks
 * Such a record is never rewritten when a task takes another key; it is read through here as the plan is built.
 */
import { areaOfRule, type Dismissal, type GanttItem, type ItemMark, type ItemMarks } from '@vikha/domain';
import { byKeys } from './days.ts';
import { keyOrder } from './taskPrefix.ts';

/** The key the task called so has now; the key itself when no task had it. */
type KeyNow = (key: string) => string;

/** The keys of these tasks as they are now, asked for by any they have or had. */
export function keysNow(items: readonly Pick<GanttItem, 'key' | 'formerKeys'>[]): KeyNow {
  const now = new Map<string, string>();
  for (const { key, formerKeys } of items) formerKeys?.forEach((former) => now.set(former, key));
  for (const { key } of items) now.set(key, key);
  return (key) => now.get(key) ?? key;
}

/** What tells a problem: its id, and the facts it rests on. */
type ProblemTold = Pick<Dismissal, 'id' | 'rule' | 'facts'>;

/** Whether the problem names tasks by their keys: one about money names its payment instead. */
function namesTasks(rule: string): boolean {
  return areaOfRule(rule) !== 'money';
}

/** The id of a problem, with the tasks it names by the keys they have now. */
export function problemIdNow(id: string, now: KeyNow): string {
  return namesTasks(id.replace(/:.*/su, '')) ? id.split(':').map(now).join(':') : id;
}

/** What the fact that names several tasks starts with. */
const KEYS = 'keys=';

/** One fact, `name=value`, the task its value names, or the several in the plan's order, by the keys they have now. */
function factNow(fact: string, now: KeyNow): string {
  if (fact.startsWith(KEYS)) {
    const keys = fact.slice(KEYS.length).split(', ').map(now);
    return `${KEYS}${keys.sort(byKeys(keyOrder)).join(', ')}`;
  }
  const at = fact.indexOf('=') + 1;
  return `${fact.slice(0, at)}${now(fact.slice(at))}`;
}

/** The problem said not to be one, with the tasks it names by the keys they have now. */
export function problemKeptNow<Told extends ProblemTold>(problem: Told, now: KeyNow): Told {
  const { id, rule, facts } = problem;
  if (!namesTasks(rule)) return problem;
  const told = facts.split(';').map((fact) => factNow(fact, now));
  return { ...problem, id: problemIdNow(id, now), facts: told.join(';') };
}

/** The last word on a mark of the task it was said of. */
export interface MarkSaid {
  readonly item: string;
  readonly mark: ItemMark;
  readonly isOn: boolean;
}

/** The marks set now by these words, the last said at the end, each on its task by the key it has now. */
export function marksNow(said: readonly MarkSaid[], now: KeyNow): ItemMarks {
  const last = new Map(said.map((one) => [JSON.stringify([now(one.item), one.mark]), one]));
  const marks: ItemMarks = {};
  for (const { item, mark, isOn } of last.values()) {
    if (isOn) marks[now(item)] = { ...marks[now(item)], [mark]: true };
  }
  return marks;
}
