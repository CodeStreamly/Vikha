// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The design system's own GanttApp, drawn to text by React on the server side: what a person reads for given props.
 *
 * @remarks
 * The vendored bundle runs as it is, in a browser with nothing in it; its effects do not run, so a click cannot be
 * tried here.
 */
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import type { Host } from '../src/presentation/host.ts';
import type { LookHost, PageHost } from '../src/presentation/viewersLook.ts';

/** What of the bundle the tests use. */
interface DesignSystem
  extends
    Omit<Host['Vikha'], 'GanttSettings'>,
    Omit<LookHost['Vikha'], 'GanttSettings'>,
    Pick<
      Window['Vikha'],
      | 'AgentKeyRows'
      | 'ClientConsent'
      | 'ClientRows'
      | 'GanttClient'
      | 'GanttDomain'
      | 'GanttFinance'
      | 'GanttInvite'
      | 'GanttItems'
      | 'GanttKinds'
      | 'GanttLinks'
      | 'GanttMoney'
      | 'GanttOffChain'
      | 'GanttOffTable'
      | 'GanttRoles'
      | 'GanttSoon'
      | 'GanttTeam'
      | 'GanttTimeOff'
      | 'GanttWork'
      | 'InvitePage'
      | 'ItemForm'
      | 'RadioList'
      | 'SIGNIN_ERRORS'
      | 'ToneText'
      | 'useI18n'
      | 'VersionPart'
    > {
  readonly GanttSettings: Host['Vikha']['GanttSettings'] & {
    readonly load: LookHost['Vikha']['GanttSettings']['load'];
    readonly save: LookHost['Vikha']['GanttSettings']['save'];
    readonly DEFAULTS: { readonly staleHours: number };
    readonly BOUNDS: { readonly staleHours: readonly [number, number] };
  };
  readonly GanttSetup: {
    readonly steps: (source: 'jira' | 'vikha') => string[];
    readonly COUNTRIES: readonly string[];
  };
}

/** The bundle's address: beside this package, wherever a copy of the package's tests runs inside it. */
const BUNDLE = `${import.meta.url.slice(0, import.meta.url.lastIndexOf('/web/'))}/design-system/bundle.js`;

/** An element that takes whatever is done to it, and draws nothing: no text on it has a width. */
const element = {
  ...{ style: {}, setAttribute: () => undefined, appendChild: () => undefined },
  getContext: () => null,
};

const [addEventListener, removeEventListener] = [() => undefined, () => undefined];
/** The settings the browser keeps for the person: the language they read in, and the areas of «Site» open in the menu. */
const own = { lang: 'en', navOpen: ['site:governance', 'site:finance', 'site:risk'] };
/** A browser with nothing in it but the person's settings; its address's hash names the screen. */
const browser = {
  ...{ React, addEventListener, removeEventListener },
  location: { hash: '', href: 'https://vikha.acme.example/', origin: 'https://vikha.acme.example' },
  localStorage: { getItem: () => JSON.stringify(own), setItem: () => undefined },
  matchMedia: () => ({ matches: false, addEventListener, removeEventListener }),
  document: { documentElement: element, head: element, body: element, createElement: () => element, addEventListener },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
};

/** Whether the bundle left its namespace on the window. */
function hasVikha(value: object): value is { readonly Vikha: DesignSystem } {
  return 'Vikha' in value;
}

/** The design system, loaded into that browser. */
export async function openDesignSystem(): Promise<DesignSystem> {
  Object.assign(globalThis, browser, { window: browser });
  await import(BUNDLE);
  if (!hasVikha(browser)) throw new Error('The bundle set no window.Vikha');
  return browser.Vikha;
}

/**
 * A page of its own drawn to text: the window it mounts into, the words a person reads on it, piece by piece, and the
 * tone each toned piece is said in.
 */
interface DrawnPage {
  readonly window: PageHost<Pick<DesignSystem, 'InvitePage' | 'SignIn' | 'ToneText' | 'useI18n'>>;
  readonly words: () => string[];
  readonly tones: () => string[];
}

/** A page drawn to text: its window, the strips above its content, its buttons and its menus' rows, as a person reads them. */
interface DrawnWindow {
  readonly window: Host;
  readonly strips: () => string[];
  /** The words on every button of the page, in its order. */
  readonly buttons: () => string[];
  /** What each piece with a name of its own is called for a reader, in its order. */
  readonly labels: () => string[];
  /** Each named row of the page's menus in its order, `*` after the one open now. */
  readonly menu: () => string[];
  /** Whether each option of the page's choices is the chosen one, in its order. */
  readonly options: () => boolean[];
  /** The words of each thing its lists offer, in its order, once `drawListsOpen` has them drawn open. */
  readonly offers: () => string[];
}

/** What a person reads of a piece of the page. */
function textOf(html: string): string {
  return html.replaceAll(/<svg.*?<\/svg>|<[^>]*>/gsu, '');
}

/** A window whose page is drawn to text on this screen, for a person who reads in this language. */
export function makeDrawnWindow(vikha: DesignSystem, screen = '', lang = 'en'): DrawnWindow {
  browser.location.hash = `#/${screen}`;
  own.lang = lang;
  let drawn = '';
  const render: ReturnType<Host['ReactDOM']['createRoot']>['render'] = (node) => {
    drawn = renderToString(node);
  };
  const document = { getElementById: (id: string) => ({ id }) };
  return {
    window: { document, React, ReactDOM: { createRoot: () => ({ render }) }, Vikha: vikha },
    strips: () => {
      const [above = ''] = drawn.split('<main');
      return [...above.matchAll(/<div class="vk-strip.*?<\/div>/gsu)].map(([strip]) => textOf(strip));
    },
    buttons: () => [...drawn.matchAll(/<button.*?<\/button>/gsu)].map(([button]) => textOf(button)),
    labels: () => [...drawn.matchAll(/ aria-label="([^"]*)"/gu)].map(([, label = '']) => label),
    menu: () =>
      [...drawn.matchAll(/<nav.*?<\/nav>/gsu)]
        .flatMap(([nav]) => [...nav.matchAll(/<button.*?<\/button>/gsu)])
        .map(([row]) => `${textOf(row)}${row.includes('aria-current="page"') ? '*' : ''}`)
        .filter((row) => row !== ''),
    offers: () => [...drawn.matchAll(/<label class="vk-radios__row">.*?<\/label>/gsu)].map(([row]) => textOf(row)),
    options: () => [...drawn.matchAll(/role="radio" aria-checked="(true|false)"/gu)].map(([, is]) => is === 'true'),
  };
}

/** A window whose page of its own is drawn to text for a person who reads in this language. */
export function makeDrawnPage(vikha: DesignSystem, lang = 'en'): DrawnPage {
  own.lang = lang;
  let drawn = '';
  const document = { getElementById: (id: string) => ({ id }), documentElement: element };
  const root = {
    render: (node: React.ReactElement) => {
      drawn = renderToString(node);
    },
  };
  return {
    window: { document, matchMedia: browser.matchMedia, React, ReactDOM: { createRoot: () => root }, Vikha: vikha },
    words: () =>
      [...drawn.matchAll(/<(h1|p|span class="vk-tonetext|button)\b.*?<\/(h1|p|span|button)>/gsu)].map(([piece]) =>
        textOf(piece),
      ),
    tones: () => [...drawn.matchAll(/vk-tonetext--(?<tone>[a-z]+)/gu)].map((piece) => piece.groups?.['tone'] ?? ''),
  };
}
