// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The window as every screen of the page sees it. */
import type { ReactElement } from 'react';
import type { GanttAppProps, GanttSettingsShape, SignInProps } from '../../../design-system/index.d.ts';
import type { SharedSettings } from '../application/ports.ts';

/**
 * The part of the window the page mounts into: `#root`, React, ReactDOM and the design system.
 *
 * @remarks
 * The bundle's types declare GanttApp as a method, yet React only calls it as a plain function, so `this` plays no
 * part, as typing it as a function component says. `#root` is any element ReactDOM takes, which only it reads.
 */
export interface Host {
  readonly document: { getElementById(id: string): object | null };
  readonly React: { createElement<P extends object>(type: (props: P) => ReactElement, props: P): ReactElement };
  readonly ReactDOM: { createRoot(host: object): { render(node: ReactElement): void } };
  readonly Vikha: {
    readonly GanttApp: (props: GanttAppProps) => ReactElement;
    readonly SignIn: (props: SignInProps) => ReactElement;
    readonly GanttSettings: { shared(settings: GanttSettingsShape): SharedSettings };
  };
}
