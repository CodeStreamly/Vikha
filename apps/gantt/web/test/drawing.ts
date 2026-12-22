// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A stand-in for the window the page mounts GanttApp into, keeping every props it draws it with.
 */
import type { ReactElement } from 'react';
import type { GanttAppProps } from '../../design-system/index.d.ts';
import type { Host } from '../src/presentation/ganttPage.ts';

/** What a page drew: every root it made and the props of every GanttApp it drew. */
interface Drawn {
  readonly roots: object[];
  readonly props: GanttAppProps[];
}

/** Nothing drawn yet. */
export function makeDrawn(): Drawn {
  return { roots: [], props: [] };
}

/** A window for the page with the elements named in `ids`, what it draws written to `drawn`. */
export function makeHost(ids: readonly string[], drawn: Drawn): Host {
  const ganttApp = (props: GanttAppProps): ReactElement => {
    drawn.props.push(props);
    return { type: 'GanttApp', props, key: null };
  };
  return {
    document: { getElementById: (id) => (ids.includes(id) ? { id } : null) },
    React: { createElement: (type, props) => type(props) },
    ReactDOM: {
      createRoot: (host) => {
        drawn.roots.push(host);
        return { render: () => undefined };
      },
    },
    Vikha: {
      GanttApp: ganttApp,
      SignIn: () => ({ type: 'SignIn', props: {}, key: null }),
      GanttSettings: { shared: ({ lang: _lang, theme: _theme, ...shared }) => shared },
    },
  };
}
