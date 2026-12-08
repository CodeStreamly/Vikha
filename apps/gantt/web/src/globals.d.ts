/**
 * The globals the page's script tags define before `host.js` runs (`src/index.html`).
 *
 * @remarks
 * React 18 UMD and the design system's bundle (`window.ConeRedGantt`, typed by `../design-system/index.d.ts`).
 */
import type * as ReactNamespace from 'react';
import type * as ReactDOMClient from 'react-dom/client';

declare global {
  interface Window {
    React: typeof ReactNamespace;
    ReactDOM: typeof ReactDOMClient;
  }
}
