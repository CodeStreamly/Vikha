// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task asked for in the page's address by a key it had before, named there by its key of today.
 *
 * @remarks
 * GanttApp keeps the address while the plan is on its way, then takes out of it a record the plan does not have, and
 * knows a task by its key of today alone: so the key is changed before GanttApp reads the address.
 */
import type { Opened } from '../application/loadPlan.ts';

/** The part of the window that holds the page's address and tells GanttApp of another one. */
export interface AddressBar {
  readonly location: { readonly hash: string };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
  dispatchEvent(event: Event): boolean;
  addEventListener(type: 'hashchange', listener: () => void): void;
}

/** A task as an address may name it. */
interface NamedTask {
  readonly key: string;
  /** Every key it had before; absent when it had none. */
  readonly formerKeys?: readonly string[];
}

/** The address with a task's key of today in place of one it had before; null when it names none so. */
function renamed(hash: string, tasks: readonly NamedTask[]): string | null {
  const start = hash.indexOf('?');
  const query = new URLSearchParams(hash.slice(start));
  const named = query.get('item') ?? '';
  if (tasks.some(({ key }) => key === named)) return null;
  const task = tasks.find(({ formerKeys }) => formerKeys?.includes(named) === true);
  if (task === undefined) return null;
  query.set('item', task.key);
  return `${hash.slice(0, start)}?${query.toString()}`;
}

/** The page's draw at its address: a task named in it by a key it had before is named by its key of today. */
export function atItsAddress<S>(
  bar: AddressBar,
  draw: (opened: Opened | 'loading', settings: S) => void,
): (opened: Opened | 'loading', settings: S) => void {
  let tasks: readonly NamedTask[] = [];
  const toToday = (): boolean => {
    const today = renamed(bar.location.hash, tasks);
    if (today !== null) bar.history.replaceState(null, '', today);
    return today !== null;
  };
  bar.addEventListener('hashchange', toToday);
  return (opened, settings) => {
    if (opened !== 'loading') {
      tasks = opened.plan?.items ?? [];
      if (toToday()) bar.dispatchEvent(new Event('popstate'));
    }
    draw(opened, settings);
  };
}
