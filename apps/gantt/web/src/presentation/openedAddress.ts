// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The record the page was opened at, kept until the plan is in.
 *
 * @remarks
 * GanttApp takes out of the address a record its plan does not have, and the plan it waits with has none: a link to a
 * record would lead nowhere whenever the plan answers after the settings.
 */
import type { Opened } from '../application/loadPlan.ts';

/** The part of the window that holds the page's address and tells GanttApp of another one. */
export interface AddressBar {
  readonly location: { readonly hash: string };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
  dispatchEvent(event: Event): boolean;
}

/** The address asked for, and the one the page waits at. */
interface Waiting {
  readonly asked: string;
  readonly at: string;
}

/**
 * The record taken out of the address until the plan is in, and with it whether it was opened as a page; null when the
 * address names none.
 */
function setAside({ location, history }: AddressBar): Waiting | null {
  const asked = location.hash;
  const start = asked.indexOf('?');
  const query = new URLSearchParams(asked.slice(start));
  if (!query.has('item')) return null;
  query.delete('item');
  query.delete('page');
  const at = asked.slice(0, start) + (query.size === 0 ? '' : `?${query.toString()}`);
  history.replaceState(null, '', at);
  return { asked, at };
}

/** The address asked for is back, and GanttApp is told of it as of the browser's «Back». */
function giveBack(bar: AddressBar, { asked }: Waiting): void {
  bar.history.replaceState(null, '', asked);
  bar.dispatchEvent(new Event('popstate'));
}

/** The page's draw at its address: a record in it waits for the plan, and is back before the plan is drawn. */
export function atItsAddress<S>(
  bar: AddressBar,
  draw: (opened: Opened | 'loading', settings: S) => void,
): (opened: Opened | 'loading', settings: S) => void {
  let waiting: Waiting | null | undefined;
  return (opened, settings) => {
    if (opened === 'loading') {
      if (waiting === undefined) waiting = setAside(bar);
    } else {
      if (waiting?.at === bar.location.hash) giveBack(bar, waiting);
      waiting = null;
    }
    draw(opened, settings);
  };
}
