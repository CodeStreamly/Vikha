// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Following what others change while the page is open: the server says only that something changed, and the page reads
 * itself again and shows it, with no reload.
 *
 * @remarks
 * The server tells a mark, `<access>.<seen>`: another first half means the person's rights changed, and the page
 * loads again; another second half, that something they see did. Only a page that is shown holds a stream: a hidden
 * one closes its own and catches up when shown, so many tabs never use up the browser's connections to the server.
 *
 * A pull of the tasks that brought nothing new moves no mark: when they were last read comes with the stream's beat, the
 * first as soon as a stream opens, and is shown with nothing read again.
 */
import type { ChangeStream, Told } from './changePorts.ts';
import { NoAccessError } from './noAccess.ts';
import type { ErrorReporter } from './ports.ts';

/** Whether the person can see the page. */
export interface Presence {
  isShown(): boolean;
  /** Hear each time the page is shown or hidden, and each time the network is back. */
  watch(heard: () => void): void;
}

/** The time of day in milliseconds, and work done every so many of them. */
export interface Pulse {
  now(): number;
  every(ms: number, work: () => void): void;
}

/** The windows a person opens over the page: a record, a form, the settings. */
export interface OpenWindows {
  isOpen(): boolean;
  /** Resolves once none is open. */
  closed(): Promise<void>;
}

/** The page's parts as read again, not shown yet. */
export interface ReadAgain {
  /** Whether they are of another workspace than the page's: it was switched in another tab. */
  readonly isElsewhere: boolean;
  /** Show them; false when the person saved meanwhile, so they are to be read again. */
  readonly take: () => boolean;
}

/** What following needs: the stream, what goes on in the browser, and the page read again or loaded again. */
interface FollowerPorts {
  readonly stream: ChangeStream;
  readonly presence: Presence;
  readonly pulse: Pulse;
  readonly windows: OpenWindows;
  /** Read the page's parts again; rejects with a {@link NoAccessError} when the person may see them no more. */
  readonly read: () => Promise<ReadAgain>;
  /** Show that the tasks were last read at this moment, over what the page shows already. */
  readonly showReadAt: (readAt: string) => Promise<void>;
  /** Read again and show at once what may change under an open window: nothing a person types into. */
  readonly readOver: () => Promise<void>;
  readonly reload: () => void;
  readonly reporter: ErrorReporter;
}

/** How long a stream may tell nothing before it is opened again: over two of the server's beats. */
const SILENCE_MS = 60_000;

/** How often the page looks whether its stream is alive and whether the machine slept. */
const LOOK_MS = 2000;

/** Looks this far apart mean the machine slept: its stream may be dead without knowing. */
const SLEPT_MS = 10_000;

/** A mark's half that stands for the person's access. */
function accessOf(mark: string): string | undefined {
  return mark.split('.')[0];
}

/**
 * The page kept up with the server from {@link ChangesFollower.start} on.
 *
 * @remarks
 * One read runs at a time; changes told meanwhile are read together once after it. What was read is not shown over an
 * open window, where the person may be typing: it is read again once the window is closed; only what `readOver` reads
 * is shown over one, at each new mark. A read that fails is reported, and the next change or beat tries it again.
 *
 * @security one who left the workspace or lost rights - the page loads again at once, even over an open window
 */
export class ChangesFollower {
  readonly #ports: FollowerPorts;
  /** Closes the stream open now; null when none is. */
  #close: (() => void) | null = null;
  #heardAt = 0;
  #lookedAt = 0;
  /** The last mark told, and the one the page shows; null before the first. */
  #told: string | null = null;
  #shown: string | null = null;
  #isReading = false;
  /** Whether what shows over an open window is to be read again, its last read failed. */
  #isOverMissed = false;
  /** Set once the page loads again: nothing is followed after it. */
  #isOver = false;

  /** A follower over these ports; nothing is opened yet. */
  constructor(ports: FollowerPorts) {
    this.#ports = ports;
  }

  /**
   * Follow from now on.
   *
   * @remarks
   * The first mark is always read after, so a change made between the page's own reads and the stream is shown.
   */
  start(): void {
    const { presence, pulse } = this.#ports;
    presence.watch(() => {
      this.#attend();
    });
    pulse.every(LOOK_MS, () => {
      this.#look();
    });
    this.#attend();
  }

  /** Close the stream, and open another when the page is shown. */
  #attend(): void {
    this.#leave();
    if (this.#isOver || !this.#ports.presence.isShown()) return;
    this.#heardAt = this.#lookedAt = this.#ports.pulse.now();
    this.#close = this.#ports.stream.open((told) => {
      this.#hear(told);
    });
  }

  #leave(): void {
    this.#close?.();
    this.#close = null;
  }

  /** Open the stream again when it has been silent too long or the machine slept. */
  #look(): void {
    const now = this.#ports.pulse.now();
    const isStale = now - this.#heardAt > SILENCE_MS || now - this.#lookedAt > SLEPT_MS;
    this.#lookedAt = now;
    if (isStale) this.#attend();
  }

  #hear(told: Told): void {
    const isBusy = this.#isReading;
    this.#heardAt = this.#ports.pulse.now();
    if (told.kind === 'gone') this.#reload();
    else if (told.kind === 'lost') void this.#check();
    else if (told.kind === 'beat') this.#hearBeat(told.readAt);
    else if ('mark' in told) {
      this.#meet(told.mark);
      if (told.kind === 'now' && isBusy) void this.#check();
    }
  }

  /**
   * A beat: what failed to be read is read again, and the moment it carries is shown on a page that shows the last mark told.
   *
   * @remarks
   * A page behind that mark leaves the moment: what it reads brings its own, and the next beat says it again. Over an open
   * window only what shows there is read.
   */
  #hearBeat(readAt: string | undefined): void {
    const { windows, showReadAt } = this.#ports;
    if (this.#isOverMissed) void this.#showOver();
    if (this.#isReading || windows.isOpen()) return;
    if (this.#told !== this.#shown) void this.#catchUp();
    else if (readAt !== undefined) void showReadAt(readAt);
  }

  /** A mark told: the page loads again when the access is another, and is read again when it shows another. */
  #meet(mark: string): void {
    const before = this.#told;
    this.#told = mark;
    if (before !== null && accessOf(before) !== accessOf(mark)) {
      this.#reload();
      return;
    }
    if (before !== mark) void this.#showOver();
    if (!this.#isReading) void this.#catchUp();
  }

  /** Show what may change under an open window as it is now. */
  async #showOver(): Promise<void> {
    this.#isOverMissed = false;
    try {
      await this.#ports.readOver();
    } catch (error: unknown) {
      this.#isOverMissed = true;
      this.#failed(error);
    }
  }

  /**
   * Whether the page is still the person's: after a stream refused, and after one opened while a read waits for a
   * window to close, when another workspace may have been opened in another tab.
   *
   * @remarks
   * Only for a page that was let in once: one refused from its start is loaded again for nothing, over and over.
   */
  async #check(): Promise<void> {
    if (this.#told === null) return;
    try {
      if ((await this.#ports.read()).isElsewhere) this.#reload();
    } catch (error: unknown) {
      this.#failed(error);
    }
  }

  /** Read the page again until it shows the last mark told, or a read of that mark failed. */
  async #catchUp(): Promise<void> {
    this.#isReading = true;
    let refused: string | null = null;
    while (this.#told !== this.#shown && this.#told !== refused && !this.#isOver) {
      const mark: string | null = this.#told;
      try {
        await this.#readOnce(mark);
      } catch (error: unknown) {
        refused = mark;
        this.#failed(error);
      }
    }
    this.#isReading = false;
  }

  /** Read the page again and show it, unless the person saved meanwhile or a window is open, which is waited for. */
  async #readOnce(mark: string | null): Promise<void> {
    const { read, windows } = this.#ports;
    const again = await read();
    if (this.#isOver) return;
    if (again.isElsewhere) this.#reload();
    else if (windows.isOpen()) await windows.closed();
    else if (again.take()) this.#shown = mark;
  }

  #failed(error: unknown): void {
    if (error instanceof NoAccessError) this.#reload();
    else this.#ports.reporter.report(error, { action: 'read what changed' });
  }

  #reload(): void {
    if (this.#isOver) return;
    this.#isOver = true;
    this.#leave();
    this.#ports.reload();
  }
}
