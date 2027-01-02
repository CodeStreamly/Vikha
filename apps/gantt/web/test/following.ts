// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An open page that follows changes, for its tests: the stream, the browser and the server's answers worked by hand.
 */
import type { Told } from '../src/application/changePorts.ts';
import { ChangesFollower, type ReadAgain } from '../src/application/changes.ts';
import { reporter } from './fixtures.ts';

/** How one read of the page's parts ends: what was read, or the failure it rejects with. */
type ReadEnd = Partial<ReadAgain> | Error;

/** What the promises settled so far lead to, done. */
export const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** The browser's side: whether the page is shown, its clock, its windows. */
function makeBrowser() {
  const state = { isShown: true, now: 1_000_000, hasWindow: false };
  const heard = { sight: (): void => undefined, beat: (): void => undefined, closed: (): void => undefined };
  const presence = {
    isShown: () => state.isShown,
    watch: (work: () => void) => {
      heard.sight = work;
    },
  };
  const pulse = {
    now: () => state.now,
    every: (_ms: number, work: () => void) => {
      heard.beat = work;
    },
  };
  const windows = {
    isOpen: () => state.hasWindow,
    closed: () =>
      new Promise<void>((resolve) => {
        heard.closed = resolve;
      }),
  };
  return { state, heard, ports: { presence, pulse, windows } };
}

/** The server's side: the stream and the reads, what is done to them written to `steps`. */
function makeServer(steps: string[]) {
  const reads: ((end: ReadEnd) => void)[] = [];
  const heard: { told: (told: Told) => void } = { told: () => undefined };
  const over: { count: number; failure: Error | null } = { count: 0, failure: null };
  const readOver = (): Promise<void> => {
    over.count += 1;
    return over.failure === null ? Promise.resolve() : Promise.reject(over.failure);
  };
  const stream = {
    open: (listener: (told: Told) => void) => {
      steps.push('open');
      heard.told = listener;
      return () => void steps.push('close');
    },
  };
  const take = (): boolean => steps.push('show') > 0;
  const read = (): Promise<ReadAgain> => {
    steps.push('read');
    return new Promise((resolve, reject) => {
      reads.push((end) => {
        if (end instanceof Error) reject(end);
        else resolve({ isElsewhere: false, take, ...end });
      });
    });
  };
  const showReadAt = (readAt: string): Promise<void> => {
    steps.push(`read at ${readAt}`);
    return Promise.resolve();
  };
  return { reads, heard, over, ports: { stream, read, showReadAt, readOver, reload: () => void steps.push('reload') } };
}

/** An open page that follows, with no window open over it, and what a test works it with. */
class FollowedPage {
  /** What happened, in order: `open` and `close` of the stream, `read`, `show`, `read at` a moment shown, `reload`. */
  readonly steps: string[] = [];
  readonly #reported = reporter();
  readonly reports = this.#reported.reports;
  readonly #browser = makeBrowser();
  readonly #server = makeServer(this.steps);

  /** How many times what shows over an open window was read, and the failure the next reads of it reject with. */
  readonly over = this.#server.over;

  /** The page starts following, shown or hidden. */
  constructor(isShown: boolean) {
    this.#browser.state.isShown = isShown;
    new ChangesFollower({ ...this.#browser.ports, ...this.#server.ports, reporter: this.#reported }).start();
  }

  /** The stream opened last tells this; what it leads to at once is done after it. */
  tell(told: Told): Promise<void> {
    this.#server.heard.told(told);
    return settled();
  }

  /** The first read waiting for its answer ends so: with nothing given, all read and shown. */
  answer(end: ReadEnd = {}): Promise<void> {
    this.#server.reads.shift()?.(end);
    return settled();
  }

  /** The clock goes on this far and the timer comes once. */
  pass(ms: number): void {
    this.#browser.state.now += ms;
    this.#browser.heard.beat();
  }

  /** The page is shown or hidden; with no change of it, the network is back. */
  see(isShown: boolean): void {
    this.#browser.state.isShown = isShown;
    this.#browser.heard.sight();
  }

  /** A window opens over the page. */
  openWindow(): void {
    this.#browser.state.hasWindow = true;
  }

  /** The window closes. */
  closeWindow(): Promise<void> {
    this.#browser.state.hasWindow = false;
    this.#browser.heard.closed();
    return settled();
  }
}

/** A page that started following, shown unless told otherwise. */
export function makeFollowedPage(isShown = true): FollowedPage {
  return new FollowedPage(isShown);
}

/** A page up to date: its stream told `a.1`, and what was read after it is shown; the steps until then forgotten. */
export async function makeFollowedUpToDate(): Promise<FollowedPage> {
  const page = makeFollowedPage();
  await page.tell({ kind: 'now', mark: 'a.1' });
  await page.answer();
  page.steps.length = 0;
  return page;
}
