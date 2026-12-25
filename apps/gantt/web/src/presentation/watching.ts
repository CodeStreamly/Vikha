// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the browser says of the person at the page: whether they see it, which windows they have open over it, and the
 * time passing.
 */
import type { OpenWindows, Presence, Pulse } from '../application/changes.ts';

/** The part of the window that is watched. */
export interface WatchedWindow {
  readonly document: {
    readonly visibilityState: string;
    addEventListener(type: 'visibilitychange', heard: () => void): void;
    querySelector(selector: string): object | null;
    readonly body: object;
  };
  addEventListener(type: 'online', heard: () => void): void;
  readonly MutationObserver: new (changed: () => void) => {
    observe(target: object, options: { readonly childList: boolean; readonly subtree: boolean }): void;
    disconnect(): void;
  };
  readonly Date: { now(): number };
  setInterval(work: () => void, ms: number): unknown;
}

/**
 * Where a person may be typing: a window of the design system over the page, which every record and form opens in, or
 * the workspace's settings, a page with a draft of its own.
 */
const WINDOW = '[role="dialog"][aria-modal="true"], .vk-setpage';

/** Whether the page is shown; heard when that changes and when the network is back. */
function presenceIn(at: WatchedWindow): Presence {
  return {
    isShown: () => at.document.visibilityState === 'visible',
    watch: (heard) => {
      at.document.addEventListener('visibilitychange', heard);
      at.addEventListener('online', heard);
    },
  };
}

/** The browser's clock and its timer. */
function pulseIn(at: WatchedWindow): Pulse {
  return {
    now: () => at.Date.now(),
    every: (ms, work) => {
      at.setInterval(work, ms);
    },
  };
}

/**
 * The design system's windows open over the page, the workspace's settings among them.
 *
 * @remarks
 * GanttApp tells the host of none, and its address does not name every one, so they are found as a screen reader finds
 * them. The page is observed only while a window is waited for.
 *
 * @knownIssue design - an open window is found by its markup until GanttApp tells the page of it (#428)
 */
function windowsIn(at: WatchedWindow): OpenWindows {
  const isOpen = (): boolean => at.document.querySelector(WINDOW) !== null;
  return {
    isOpen,
    closed: () =>
      new Promise((resolve) => {
        const observer = new at.MutationObserver(() => {
          if (isOpen()) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(at.document.body, { childList: true, subtree: true });
      }),
  };
}

/** All that is watched of the person in this window. */
export function watchedIn(at: WatchedWindow): {
  readonly presence: Presence;
  readonly pulse: Pulse;
  readonly windows: OpenWindows;
} {
  return { presence: presenceIn(at), pulse: pulseIn(at), windows: windowsIn(at) };
}
