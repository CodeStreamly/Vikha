// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy updates itself at night: on by default, switched off in Settings, the environment above both.
 *
 * @remarks
 * It starts the same update the Settings button starts, through the updater, so the dump before it and the way back
 * after a failed start are the same. A release marked breaking is never started here (`nightTarget`).
 */
import { isNight, nightTarget } from '../domain/updates.ts';
import type { Clock, NightLog, ReleaseFeed, SettingsStore, Updater } from './ports.ts';

/** How often the night job looks whether to update: every ten minutes. */
export const NIGHT_TICK_MS = 600_000;

/** The setting that switches night updates; absent means on. */
const AUTO_UPDATE = 'autoUpdate';

/** What the night job works with. */
export interface Night {
  readonly feed: ReleaseFeed;
  readonly updater: Updater;
  readonly clock: Clock;
  readonly settings: SettingsStore;
  /** The version the copy runs. */
  readonly running: string;
  /** The environment's word, above the setting; null when it says nothing. */
  readonly isOnByCopy: boolean | null;
  /** Where each night start is kept, so Settings can say it after the restart. */
  readonly log: NightLog;
}

/** Night updates of the copy, one tick at a time. */
export class NightUpdates {
  readonly #with: Night;

  /** The job over these ports; nothing runs yet. */
  constructor(night: Night) {
    this.#with = night;
  }

  /**
   * Start tonight's update when it is night, night updates are on and a release may go in by itself.
   *
   * @remarks
   * Answers the version started, or null when nothing was; rejects when the registry or the updater cannot be read.
   */
  async tick(): Promise<string | null> {
    const { feed, updater, clock, running, log } = this.#with;
    if (!isNight(clock.minute()) || !(await this.#isOn())) return null;
    const [published, last] = await Promise.all([feed.versions(), updater.progress()]);
    const target = nightTarget({ running, published, last });
    if (target === null) return null;
    await updater.start(target);
    await log.keep({ version: target, at: clock.minute() });
    return target;
  }

  /** Whether night updates are on: the environment's word, else the setting, else on. */
  async #isOn(): Promise<boolean> {
    if (this.#with.isOnByCopy !== null) return this.#with.isOnByCopy;
    const saved = await this.#with.settings.read();
    return saved?.settings[AUTO_UPDATE] !== false;
  }
}
