// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The part of a window a page of its own mounts into, for the tests of the consent window and the workspace's delete:
 * `#root`, the viewer's look in this browser, React, and what was drawn.
 */
import type { ReactElement } from 'react';
import type { GanttSettingsShape, Lang } from '../../design-system/index.d.ts';
import type { PageAddress } from '../src/application/signInPage.ts';
import type { Host } from '../src/presentation/host.ts';
import type { LookHost } from '../src/presentation/viewersLook.ts';

/** The viewer's language and theme in this browser, and whether the system is dark. */
export interface Look extends Pick<GanttSettingsShape, 'lang' | 'theme'> {
  readonly isSystemDark: boolean;
}

/** Russian, the light theme. */
export const LIGHT_RU: Look = { lang: 'ru', theme: 'light', isSystemDark: false };

/** Each language with a theme the viewer keeps, and the theme a page is drawn in. */
export const LOOKS: readonly [Look, string][] = [
  [{ lang: 'en', theme: 'dark', isSystemDark: false }, 'dark'],
  [{ lang: 'ru', theme: 'system', isSystemDark: true }, 'dark'],
  [{ lang: 'uk', theme: 'system', isSystemDark: false }, 'light'],
  [{ lang: 'en', theme: 'light', isSystemDark: true }, 'light'],
];

/** The attributes the root element is given in each of {@link LOOKS}, in the same order. */
export const LOOKS_SET: readonly (readonly string[])[] = [
  ['lang=en', 'data-theme=dark'],
  ['lang=ru', 'data-theme=dark'],
  ['lang=uk', 'data-theme=light'],
  ['lang=en', 'data-theme=light'],
];

/** What a page did: the props its component got, what its use cases were given, and what it drew and set. */
export interface Seen<P> {
  readonly props: P[];
  readonly asked: string[];
  /** The root element's attributes as set, `name=value`. */
  readonly attributes: string[];
  /** The language contexts' props: the words given, and the element under them. */
  readonly provided: object[];
  readonly rendered: ReactElement[];
  /** The languages saved in this browser, in order. */
  readonly saved: Lang[];
}

/** Nothing seen yet. */
export function makeSeen<P>(): Seen<P> {
  return { props: [], asked: [], attributes: [], provided: [], rendered: [], saved: [] };
}

/** A component of the design system, as React is handed it. */
function isComponent(type: unknown): type is (props: object) => ReactElement {
  return typeof type === 'function';
}

/** The window's parts a page of its own mounts with. */
type MountHost = Omit<LookHost, 'document' | 'Vikha'> & {
  readonly document: LookHost['document'] & Host['document'];
  readonly ReactDOM: Host['ReactDOM'];
  readonly Vikha: LookHost['Vikha'];
};

/**
 * `#root` when `hasRoot`, the viewer's look, React drawing a component by calling it and a language context as its
 * props, and a root that keeps what it renders, all written to `seen`.
 *
 * @remarks
 * A language saved is the one the settings load from then on, as in a browser.
 */
function mountHost<P>(seen: Seen<P>, look: Look = LIGHT_RU, hasRoot = true): MountHost {
  let lang = look.lang;
  return {
    document: {
      getElementById: (id) => (hasRoot && id === 'root' ? { id } : null),
      documentElement: { setAttribute: (name, value) => seen.attributes.push(`${name}=${value}`) },
    },
    matchMedia: (query) => ({ matches: query === '(prefers-color-scheme: dark)' && look.isSystemDark }),
    React: {
      createElement: (type, props) => {
        if (isComponent(type)) return type(props);
        seen.provided.push(props);
        return { type: 'Provider', props, key: null };
      },
    },
    ReactDOM: { createRoot: () => ({ render: (node) => seen.rendered.push(node) }) },
    Vikha: {
      GanttSettings: {
        load: () => ({ lang, theme: look.theme }),
        save: (settings) => {
          lang = settings.lang ?? lang;
          seen.saved.push(lang);
        },
      },
      GanttI18n: { make: (lang: Lang) => ({ lang }) },
      GanttI18nContext: { Provider: 'Provider' },
    },
  };
}

/** A stand-in for the design system's component of this name: it draws nothing and keeps every props it gets. */
export function keptProps<P>(name: string, kept: P[]): (props: P) => ReactElement {
  return (props) => {
    kept.push(props);
    return { type: name, props, key: null };
  };
}

/** The window's address at this page of the copy's own, everywhere it goes and is rewritten to kept in `steps`; rewritten, it is there, as a browser's is. */
export function makeAddress(
  steps: string[],
  page: Pick<PageAddress, 'pathname' | 'search'> & { readonly hash?: string; readonly hostname?: string },
): {
  readonly location: PageAddress & {
    readonly hostname: string;
    assign(url: string): void;
    replace(url: string): void;
    reload(): void;
  };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
} {
  const location = {
    hash: '',
    hostname: 'vikha.local',
    ...page,
    assign: (url: string) => steps.push(`go ${url}`),
    replace: (url: string) => steps.push(`led to ${url}`),
    reload: () => steps.push('reload'),
  };
  const replaceState = (_state: null, unused: string, url: string): void => {
    steps.push(`rewrite ${unused}${url}`);
    const { pathname, search, hash } = new URL(url, 'https://vikha.local');
    Object.assign(location, { pathname, search, hash });
  };
  return { location, history: { replaceState } };
}

/** An entry by name that lets everybody in, each name kept in `steps`. */
export function fakeEnter(steps: string[]): (name: string) => Promise<void> {
  return (name) => {
    steps.push(`enter ${name}`);
    return Promise.resolve();
  };
}

/** How the window is set up: the viewer's look, and whether it has `#root`. */
interface Setup {
  readonly look?: Look;
  readonly hasRoot?: boolean;
}

/** The window with these parts of the design system standing in beside the look's. */
export function mountedWith<P, V extends object>(
  seen: Seen<P>,
  vikha: V,
  setup: Setup = {},
): MountHost & { readonly Vikha: LookHost['Vikha'] & V } {
  const host = mountHost(seen, setup.look, setup.hasRoot);
  return { ...host, Vikha: { ...host.Vikha, ...vikha } };
}
