// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A page of its own (the consent window, the workspace's delete) in the viewer's language and theme, as GanttApp draws
 * the main page.
 *
 * @remarks
 * Both are the viewer's own settings, kept in this browser (`GanttSettings.load`). The page's root element takes the
 * language and the theme (`lang`, `data-theme`: the tokens switch on it), and the design system's parts read the
 * language from its context: outside one they speak Russian. A theme set to follow the system is read once, when the
 * page is drawn.
 */
import type { ReactElement } from 'react';
import type { GanttSettingsShape, Lang } from '../../../design-system/index.d.ts';
import type { Host } from './host.ts';

/** The query that says the system is dark. */
const DARK = '(prefers-color-scheme: dark)';

/** The part of the window that holds the viewer's look: the root element, the system's theme, the settings and words. */
export interface LookHost {
  readonly document: { readonly documentElement: { setAttribute(name: string, value: string): void } };
  matchMedia(query: string): { readonly matches: boolean };
  readonly React: { createElement(type: unknown, props: object): ReactElement };
  readonly Vikha: {
    readonly GanttSettings: {
      load(): Pick<GanttSettingsShape, 'lang' | 'theme'>;
      save(settings: Partial<Pick<GanttSettingsShape, 'lang'>>): void;
    };
    readonly GanttI18n: { make(lang: Lang): object };
    readonly GanttI18nContext: unknown;
  };
}

/** The part of the window a page of its own mounts into: `#root`, the viewer's look, React and its design parts. */
export type PageHost<Parts> = LookHost & {
  readonly document: LookHost['document'] & Host['document'];
  readonly ReactDOM: Host['ReactDOM'];
  readonly Vikha: LookHost['Vikha'] & Parts;
};

/** Whether the value is a React context, which holds its Provider. */
function isContext(value: unknown): value is { readonly Provider: unknown } {
  return typeof value === 'object' && value !== null && 'Provider' in value;
}

/**
 * The page drawn for the viewer's language, under the design system's words in it, the root element in their theme.
 *
 * @throws Error when the design system holds no language context.
 */
export function inViewersLook(window: LookHost, draw: (lang: Lang) => ReactElement): ReactElement {
  const { lang, theme } = window.Vikha.GanttSettings.load();
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia(DARK).matches);
  const root = window.document.documentElement;
  root.setAttribute('lang', lang);
  root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const context = window.Vikha.GanttI18nContext;
  if (!isContext(context)) throw new Error('The design system has no GanttI18nContext');
  return window.React.createElement(context.Provider, {
    value: window.Vikha.GanttI18n.make(lang),
    children: draw(lang),
  });
}

/** What a page is drawn into. */
export type PageRoot = ReturnType<Host['ReactDOM']['createRoot']>;

/** The root made for each element drawn into, so a later screen renders into it and makes no second one. */
const roots = new WeakMap<object, PageRoot>();

/**
 * The page's `#root`, to draw into as often as the page changes; the same for every screen of the page.
 *
 * @throws Error when the page has no `#root`.
 */
export function pageRoot(window: PageHost<object>): PageRoot {
  const root = window.document.getElementById('root');
  if (root === null) throw new Error('The page has no #root');
  const kept = roots.get(root) ?? window.ReactDOM.createRoot(root);
  roots.set(root, kept);
  return kept;
}

/** Mount a page of its own into `#root`, in the viewer's look, once. */
export function mountInLook(window: PageHost<object>, draw: () => ReactElement): void {
  pageRoot(window).render(inViewersLook(window, draw));
}

/** The page's language and the switch that changes it. */
interface LanguageChoice {
  readonly lang: Lang;
  readonly onLang: (lang: Lang) => void;
}

/**
 * Render the page into `root` in the viewer's look, with a language switch that keeps the choice in this browser.
 *
 * @remarks
 * A language chosen is saved over the rest of the viewer's settings, which a save replaces whole, and the page is
 * drawn again in it at once.
 */
export function renderWithLanguage(
  window: LookHost,
  root: PageRoot,
  draw: (choice: LanguageChoice) => ReactElement,
): void {
  const onLang = (lang: Lang): void => {
    const { GanttSettings } = window.Vikha;
    GanttSettings.save({ ...GanttSettings.load(), lang });
    renderWithLanguage(window, root, draw);
  };
  root.render(inViewersLook(window, (lang) => draw({ lang, onLang })));
}
