// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The switch of the copy's night updates, as GanttApp shows it: one for the whole copy, kept by the server apart from
 * every workspace's settings.
 *
 * @remarks
 * GanttApp reads the switch from the settings it is handed (`autoUpdate`) and reports a turn as a change of them. So the
 * page lays the copy's value over the settings it hands, and sends a turn to the copy, never with the settings.
 */
import { Serial, type ServerUpdates } from '@vikha/domain';
import { NoAccessError } from './noAccess.ts';
import type { ErrorReporter, SharedSettings } from './ports.ts';
import { reportedUnless } from './reporting.ts';

/** Where GanttApp's settings say whether night updates are on. */
interface Switched {
  readonly autoUpdate?: unknown;
}

/** The shared settings as GanttApp is handed them; null when it keeps its own. */
type Handed = (Partial<SharedSettings> & Switched) | null;

/** What the switch needs of the server: a turn, its last answer about updates, and asking it again. */
interface NightServer {
  /** Turn the copy's night updates on or off; rejects with the server's reason when it did not. */
  readonly turn: (isOn: boolean) => Promise<void>;
  /** The last answer, another object for each; null before the first. */
  readonly shown: () => ServerUpdates | null;
  /** Ask again and draw the page; never rejects. */
  readonly read: () => Promise<void>;
  readonly reporter: ErrorReporter;
}

/** A turn refused to this person is told to them; any other failure is reported. */
const REFUSED = { kind: NoAccessError, action: 'turn the night updates' };

/** The settings without the switch, which is no part of a workspace's. */
export function withoutNight<S extends object>(settings: S & Switched): Omit<S & Switched, 'autoUpdate'> {
  const { autoUpdate: _night, ...rest } = settings;
  return rest;
}

/** The copy's switch among the settings of the workspace open on this page. */
export class NightSwitch {
  readonly #server: NightServer;
  readonly #turning = new Serial();
  /** The settings the page was last drawn with, and what GanttApp was handed for them. */
  #drawn: Partial<SharedSettings> | null = null;
  #handed: Handed = null;
  /** The settings as GanttApp has them: last drawn, or changed there since. */
  #latest: Partial<SharedSettings> = {};
  /** The last answer looked at. */
  #answer: ServerUpdates | null = null;
  /** Whether GanttApp shows the switch on; null until it is known. */
  #isShown: boolean | null = null;
  #hasReported = false;
  /** Whether the switch shown is a turn the server did not keep. */
  #hasFailed = false;
  /** How many turns wait to be kept: an answer read meanwhile may be older than they are. */
  #waiting = 0;

  /** Over this server; nothing is asked before a turn. */
  constructor(server: NightServer) {
    this.#server = server;
  }

  /**
   * The settings to hand GanttApp at this draw: the page's, with the copy's switch as the server last said it.
   *
   * @remarks
   * GanttApp takes every new object over what it shows. So it is handed the one before until the page has other settings
   * or the switch was turned elsewhere, and then with every change made in it since.
   */
  over(settings: Partial<SharedSettings> | null): Handed {
    const isNews = this.#hear();
    if (settings === null) return null;
    if (settings === this.#drawn && !isNews) return this.#handed;
    if (settings !== this.#drawn) this.#latest = settings;
    this.#drawn = settings;
    this.#handed = this.#isShown === null ? this.#latest : { ...this.#latest, autoUpdate: this.#isShown };
    return this.#handed;
  }

  /**
   * Keep what GanttApp reported: the settings through `save`, without the switch, and a turn of it in the copy.
   *
   * @remarks
   * Rejects when either was not kept. A turn that was not stays shown, and is sent again with the next report («Try
   * again»), until the server's next answer; one refused to this person goes back at once.
   */
  async keep(reported: SharedSettings & Switched, save: (shared: SharedSettings) => Promise<void>): Promise<void> {
    const { autoUpdate: isOn, ...shared } = reported;
    this.#latest = shared;
    const turned = typeof isOn === 'boolean' && this.#isTurn(isOn) ? this.#turn(isOn) : null;
    await Promise.all([save(shared), turned]);
  }

  /** Look at the server's last answer; true when it turned the switch shown. */
  #hear(): boolean {
    const answer = this.#server.shown();
    if (answer === this.#answer) return false;
    this.#answer = answer;
    const isOn = answer?.night?.on;
    if (isOn === undefined || this.#waiting > 0) return false;
    this.#hasFailed = false;
    const isNews = isOn !== this.#isShown;
    this.#isShown = isOn;
    return isNews;
  }

  /**
   * Whether a report is a person's turn, the switch it shows remembered.
   *
   * @remarks
   * The first one never is: GanttApp reports its settings as it opens, on by default when it was handed no switch yet.
   */
  #isTurn(isOn: boolean): boolean {
    if (!this.#hasReported) {
      this.#hasReported = true;
      this.#isShown ??= isOn;
      return false;
    }
    const isTurn = this.#hasFailed || isOn !== this.#isShown;
    this.#isShown = isOn;
    return isTurn;
  }

  /** Turn it in the copy once the turns before are done, then ask what is so now. */
  #turn(isOn: boolean): Promise<void> {
    this.#waiting += 1;
    return this.#turning.run(async () => {
      try {
        await reportedUnless(this.#server.reporter, REFUSED, () => this.#server.turn(isOn));
        this.#hasFailed = false;
      } catch (error: unknown) {
        this.#hasFailed = !(error instanceof NoAccessError);
        throw error;
      } finally {
        this.#waiting -= 1;
        if (!this.#hasFailed) await this.#server.read();
      }
    });
  }
}
