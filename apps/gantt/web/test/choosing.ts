// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The design system's list to choose from, drawn open on a page that is pressed: its `RadioList` in place of its
 * `Select`, each thing it offers called by the list and by itself, such as «For all: High: Low».
 *
 * @remarks
 * A `Select` lays its list out beside the field once opened, which asks more of a browser than a test has.
 */
import * as React from 'react';

/** What a list to choose from is given. */
type ListProps = Parameters<Window['Vikha']['Select']>[0];

/** The same list, each of its offers called by it too. */
function namedIn(list: ListProps): ListProps {
  return { ...list, options: list.options.map((offer) => ({ ...offer, label: `${list.label}: ${offer.label}` })) };
}

/** Draw every list to choose from open from now on, by this design system. */
export function drawListsOpen(design: Pick<Window['Vikha'], 'RadioList'>): void {
  const createElement = (type: { readonly name?: string }, props: ListProps, ...inside: readonly unknown[]): unknown =>
    Reflect.apply(
      React.createElement,
      null,
      type.name === 'Select' ? [design.RadioList, namedIn(props)] : [type, props, ...inside],
    );
  Object.assign(globalThis, { React: { ...React, createElement } });
}
