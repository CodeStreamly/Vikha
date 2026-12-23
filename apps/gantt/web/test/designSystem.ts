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
import type { Host } from '../src/presentation/ganttPage.ts';

/** What of the bundle the tests use. */
interface DesignSystem extends Omit<Host['Vikha'], 'GanttSettings'> {
  readonly GanttSettings: Host['Vikha']['GanttSettings'] & {
    readonly DEFAULTS: { readonly staleHours: number };
    readonly BOUNDS: { readonly staleHours: readonly [number, number] };
  };
}

/** The bundle's address: beside this package, wherever a copy of the package's tests runs inside it. */
const BUNDLE = `${import.meta.url.slice(0, import.meta.url.lastIndexOf('/web/'))}/design-system/bundle.js`;

/** An element that takes whatever is done to it. */
const element = { style: {}, setAttribute: () => undefined, appendChild: () => undefined };

const [addEventListener, removeEventListener] = [() => undefined, () => undefined];
/** A browser with nothing in it; its address's hash names the screen. */
const browser = {
  ...{ React, addEventListener, removeEventListener },
  location: { hash: '', href: 'https://vikha.acme.example/', origin: 'https://vikha.acme.example' },
  localStorage: { getItem: () => '{"lang":"en"}', setItem: () => undefined },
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

/** A window whose page is drawn to text on this screen, and the strips above its content as a person reads them. */
export function makeDrawnWindow(vikha: DesignSystem, screen = ''): { window: Host; strips: () => string[] } {
  browser.location.hash = `#/${screen}`;
  let drawn = '';
  const render: ReturnType<Host['ReactDOM']['createRoot']>['render'] = (node) => {
    drawn = renderToString(node);
  };
  const document = { getElementById: (id: string) => ({ id }) };
  return {
    window: { document, React, ReactDOM: { createRoot: () => ({ render }) }, Vikha: vikha },
    strips: () => {
      const [above = ''] = drawn.split('<main');
      return [...above.matchAll(/<div class="vk-strip.*?<\/div>/gsu)].map(([strip]) =>
        strip.replaceAll(/<svg.*?<\/svg>|<[^>]*>/gsu, ''),
      );
    },
  };
}
