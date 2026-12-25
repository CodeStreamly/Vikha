// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The globals the page's script tags define before `host.js` runs (`src/index.html`).
 *
 * @remarks
 * React 18 UMD and the design system's bundle (`window.Vikha`, typed by `../design-system/index.d.ts`).
 */
import type * as ReactNamespace from 'react';
import type * as ReactDOMClient from 'react-dom/client';

declare global {
  /**
   * The page as it was built, put in by the build (`builder/build.mjs` → `define`): the product's version
   * (`version.txt`; the version after the last release in the development copy), and the commit and moment of the
   * image's build (`VIKHA_BUILD`, `VIKHA_BUILT_AT`), empty outside an image.
   */
  const VIKHA_PAGE: { readonly version: string; readonly build: string; readonly builtAt: string };

  interface Window {
    React: typeof ReactNamespace;
    ReactDOM: typeof ReactDOMClient;
  }
}
