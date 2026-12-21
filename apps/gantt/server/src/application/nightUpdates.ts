// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy updates itself at night: on by default, switched off in Settings, the environment above both.
 *
 * @remarks
 * It starts the same update the Settings button starts, through the updater, so the dump before it and the way back
 * after a failed start are the same. A release marked breaking, or an edge build past a breaking change, is never
 * started here (`tonightOf`).
 */
import type { Build } from '../domain/channels.ts';
import { AUTO_UPDATE, isNight, isNightOn } from '../domain/updates.ts';
import { channelNow, tonightOf } from './channels.ts';
import type { ReleaseFeed } from './ports.ts';
import type { ButtonCopy } from './updateStatus.ts';

/** How often the night job looks whether to update: every ten minutes. */
export const NIGHT_TICK_MS = 600_000;

/** What the night job works with: what the button does, the releases and the build the copy runs. */
export interface Night extends Omit<ButtonCopy, 'times'> {
  readonly feed: ReleaseFeed;
  readonly running: Build;
}

/** Night updates of the copy, one tick at a time. */
export class NightUpdates {
  readonly #with: Night;

  /** The job over these ports; nothing runs yet. */
  constructor(night: Night) {
    this.#with = night;
  }

  /**
   * Start tonight's update when it is night, night updates are on and something on the copy's channel may go in by
   * itself: a release on Stable, an edge build on Edge.
   *
   * @remarks
   * Answers the version started, or null when nothing was; rejects when the registry or the updater cannot be read.
   */
  async tick(): Promise<string | null> {
    const { feed, updater, clock, running, log, builds } = this.#with;
    if (!isNight(clock.minute()) || !(await this.#isOn())) return null;
    const [published, last, channel] = await Promise.all([
      feed.versions(),
      updater.progress(),
      channelNow(this.#with.channel),
    ]);
    const target = await tonightOf({ channel, running, published, builds }, last);
    if (target === null) return null;
    await updater.start(target);
    await log.keep({ version: target, at: clock.minute() });
    return target;
  }

  /** Whether night updates are on: the environment's word, else the setting, else on. */
  async #isOn(): Promise<boolean> {
    if (this.#with.isOnByCopy !== null) return this.#with.isOnByCopy;
    const saved = await this.#with.settings.read();
    return isNightOn(null, saved?.settings[AUTO_UPDATE]);
  }
}
