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
  /** The product's version this page was built from (`version.txt`), put in by the build (`build.mjs` → `define`). */
  const VIKHA_PAGE_VERSION: string;

  interface Window {
    React: typeof ReactNamespace;
    ReactDOM: typeof ReactDOMClient;
  }
}
