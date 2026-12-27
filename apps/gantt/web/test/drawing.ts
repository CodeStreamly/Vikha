// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A stand-in for the window the page mounts GanttApp into, keeping every props it draws it with, and what the page is mounted
 * with.
 */
import type { ReactElement } from 'react';
import type { GanttAppProps } from '../../design-system/index.d.ts';
import type { Opened } from '../src/application/loadPlan.ts';
import type { PulledPlan } from '../src/application/ports.ts';
import type { mountPage, PropDeps } from '../src/presentation/ganttPage.ts';
import type { Host } from '../src/presentation/host.ts';
import type { AddressBar } from '../src/presentation/openedAddress.ts';
import { versionProps } from '../src/presentation/versionProps.ts';
import { plan } from './fixtures.ts';

/** What a page drew: every root it made and the props of every GanttApp it drew. */
interface Drawn {
  readonly roots: object[];
  readonly props: GanttAppProps[];
}

/** Nothing drawn yet. */
export function makeDrawn(): Drawn {
  return { roots: [], props: [] };
}

/** The plan as opened, with no tracker's notice above it. */
export function makeOpened(): Extract<Opened, { readonly plan: PulledPlan }> {
  return { plan: plan(), strip: '', state: 'ready' };
}

/** An address bar at this hash; each event it is told is written to `told`, with where the bar stood then. */
export function makeAddress(hash = ''): {
  readonly at: AddressBar;
  readonly told: string[];
  /** Put another address into the bar, as a link pressed or pasted does. */
  readonly go: (to: string) => void;
} {
  const [location, told] = [{ hash }, new Array<string>()];
  const history = {
    replaceState: (_state: null, unused: string, url: string) => {
      location.hash = `${unused}${url}`;
    },
  };
  const dispatchEvent = ({ type }: Event): boolean => told.push(`${type} at ${location.hash}`) > 0;
  const listeners: (() => void)[] = [];
  const addEventListener = (_type: 'hashchange', listener: () => void): void => void listeners.push(listener);
  const go = (to: string): void => {
    location.hash = to;
    for (const listener of listeners) listener();
  };
  return { at: { location, history, dispatchEvent, addEventListener }, told, go };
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

const unused = (): Promise<never> => Promise.reject(new Error('unused'));

/** What GanttApp's props are made from on 3 Dec 2026, problems going to Vikha's developers: each settings change written to `heard`, every call refused. */
export function makePropDeps(heard: unknown[] = []): PropDeps {
  return {
    today: '2026-12-03',
    clock: () => new Date('2026-12-03T18:00:00Z'),
    problems: () => ({ to: 'github' }),
    onRefresh: unused,
    onItemSave: unused,
    onSettings: (s) => {
      heard.push(s);
      return Promise.resolve();
    },
    onPaymentSave: unused,
    onCostSave: unused,
    onProjectSave: unused,
    onProblemSave: unused,
    onMarkSave: unused,
    onTimeOffSave: unused,
    onPersonSave: unused,
    onProfileSave: unused,
    onWorkSave: unused,
    getRate: unused,
    share: ({ lang: _lang, theme: _theme, ...shared }) => shared,
  };
}

/** The version the page shows: 0.8.0 from the server and the page, nothing to offer. */
export const PAGE_VERSION = versionProps(
  null,
  { version: '0.8.0', build: '', builtAt: '' },
  { onUpdate: () => undefined, onCheck: () => Promise.resolve(), onChannel: () => Promise.resolve() },
);

/** The page's dependencies with a window, each settings change it hears written to `heard`. */
export function makePageDeps(window: Host, heard: unknown[] = []): Parameters<typeof mountPage>[0] {
  return {
    ...makePropDeps(heard),
    window,
    versionProps: () => PAGE_VERSION,
    connections: () => ({}),
    workspace: () => ({}),
    copySignIn: () => ({}),
    team: () => ({ members: null, onMemberSave: unused }),
    notes: () => ({}),
    hearing: [],
    signedIn: null,
  };
}
