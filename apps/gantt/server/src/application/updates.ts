// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Updates as Settings shows them: the version running, the newest published release, and an update started through
 * the copy's updater.
 *
 * @remarks
 * A copy without an updater (development, or a copy installed without it) says its updates are by command. What
 * cannot be read (the registry, the updater) is said in `problem`, never dropped: Settings shows the reason.
 *
 * Who may start one: until sign-in exists, whoever the server answers (127.0.0.1 and
 * the allowed hosts) holds the settings right; once it exists, the route asks for that right before `start`.
 */
import { isNewer, newestRelease, type NightRun, type NightShown, type UpdateShown } from '@vikha/domain';
import { RefusedError } from '../domain/recording.ts';
import {
  AUTO_UPDATE,
  IDLE,
  isByHand,
  isNightOn,
  nightMissed,
  nightShown,
  nightTarget,
  shownUpdate,
  updateRefusal,
  type UpdateProgress,
} from '../domain/updates.ts';
import type { Clock, NightLog, ReleaseFeed, ReleaseTimes, SettingsStore, Updater } from './ports.ts';

/** How this copy is updated: by the button (it has an updater) or by a command run in its folder. */
type UpdateWay = 'button' | 'command';

/** A release, its notes, and whether it needs a person's steps. */
interface Release {
  readonly version: string;
  readonly notesUrl: string;
  readonly manual: boolean;
}

/** What Settings shows about this copy's version and its updates. */
interface UpdateStatus {
  /** The version running. */
  readonly current: string;
  /** The short commit it was built from; empty when not built from one. */
  readonly build: string;
  /** When its image was built (ISO 8601); empty when not built as an image. */
  readonly builtAt: string;
  /** The running release's notes. */
  readonly notesUrl: string;
  readonly by: UpdateWay;
  /** The newest published release when it is newer than the running one; else null. */
  readonly latest: Release | null;
  /** The guide to updating by command. */
  readonly guideUrl: string;
  readonly update: UpdateShown;
  /** Night updates; null for a copy updated by command. */
  readonly night: NightShown | null;
  /** What could not be read, readable; null when everything was. */
  readonly problem: string | null;
}

/** The running copy, and where releases' notes (the version appended) and the guide to updating are. */
export interface RunningCopy {
  readonly version: string;
  readonly build: string;
  readonly builtAt: string;
  readonly notesBase: string;
  readonly guideUrl: string;
}

/**
 * A copy's button: its updater, the night updates it started, the copy's own word on them (null: none), the shared
 * settings, when releases came out, and the team's clock.
 */
export interface ButtonCopy {
  readonly updater: Updater;
  readonly log: NightLog;
  readonly isOnByCopy: boolean | null;
  readonly settings: SettingsStore;
  readonly times: ReleaseTimes;
  readonly clock: Clock;
}

/** An error's message, for a person to read. */
function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A value, or the reason it could not be read. */
type Read<T> = { readonly value: T } | { readonly problem: string };

/** The value read, or the fallback. */
function valueOf<T>(read: Read<T>, fallback: T): T {
  return 'value' in read ? read.value : fallback;
}

/** Versions and updates of this copy. */
export class UpdateService {
  readonly #copy: RunningCopy;
  readonly #feed: ReleaseFeed;
  readonly #button: ButtonCopy | null;

  /** The service over the copy, the registry's releases, and its button (null when it is updated by command). */
  constructor(copy: RunningCopy, feed: ReleaseFeed, button: ButtonCopy | null) {
    this.#copy = copy;
    this.#feed = feed;
    this.#button = button;
  }

  /**
   * Ask the releases now, past what is kept, then answer the status they give.
   *
   * @throws Error with the reason, for a person to read, when the releases could not be read.
   */
  async check(): Promise<UpdateStatus> {
    try {
      await this.#feed.checkNow();
    } catch (error: unknown) {
      throw new Error(`the releases could not be read: ${reasonOf(error)}`, { cause: error });
    }
    return this.status();
  }

  /** The version running, a newer release if there is one, how to update, the night updates and the last update. */
  async status(): Promise<UpdateStatus> {
    const [found, progress, last] = await Promise.all([this.#published(), this.#progress(), this.#lastNight()]);
    const missed = await this.#missed(valueOf(found, null), valueOf(progress, null));
    const problems = [found, progress, last, missed].flatMap((read) => ('problem' in read ? [read.problem] : []));
    const { version, build, builtAt, notesBase, guideUrl } = this.#copy;
    const isOnByCopy = this.#button?.isOnByCopy ?? null;
    const facts = { isOnByCopy, running: version, last: valueOf(last, null), missed: valueOf(missed, null) };
    return {
      current: version,
      build,
      builtAt,
      notesUrl: `${notesBase}${version}`,
      by: this.#button === null ? 'command' : 'button',
      latest: this.#newer(valueOf(found, [])),
      guideUrl,
      update: shownUpdate(valueOf(progress, IDLE)),
      night: this.#button === null ? null : nightShown(facts),
      problem: problems.join('; ') || null,
    };
  }

  /**
   * Start the update to the version through the updater.
   *
   * @throws RefusedError when the copy has no updater, or the version is not a published release newer than the
   * running one.
   */
  async start(version: string): Promise<UpdateProgress> {
    if (this.#button === null) {
      throw new RefusedError(`this copy is updated by command, in its folder: bash upgrade.sh ${version}`);
    }
    const published = await this.#feed.versions();
    const refusal = updateRefusal({ target: version, running: this.#copy.version, published });
    if (refusal !== null) throw new RefusedError(refusal);
    return this.#button.updater.start(version);
  }

  /** The newest release when it is newer than the running one, its notes and whether it needs a person; else null. */
  #newer(published: readonly string[]): Release | null {
    const newest = newestRelease(published);
    if (newest === null || !isNewer(newest, this.#copy.version)) return null;
    return { version: newest, notesUrl: `${this.#copy.notesBase}${newest}`, manual: isByHand(newest, published) };
  }

  /** The tags published, or why the registry could not be read. */
  async #published(): Promise<Read<readonly string[]>> {
    try {
      return { value: await this.#feed.versions() };
    } catch (error: unknown) {
      return { problem: `the newest release is unknown: ${reasonOf(error)}` };
    }
  }

  /** The updater's progress, or why it could not be read; idle without one. */
  async #progress(): Promise<Read<UpdateProgress>> {
    if (this.#button === null) return { value: IDLE };
    try {
      return { value: await this.#button.updater.progress() };
    } catch (error: unknown) {
      return { problem: `the updater did not answer: ${reasonOf(error)}` };
    }
  }

  /**
   * The release a night update missed, or why that could not be read; none without a button, or when the releases
   * or the updater could not be read (nothing is claimed then).
   */
  async #missed(published: readonly string[] | null, last: UpdateProgress | null): Promise<Read<string | null>> {
    if (this.#button === null || published === null || last === null) return { value: null };
    const { settings, times, clock, isOnByCopy } = this.#button;
    const night = { running: this.#copy.version, published, last };
    const target = nightTarget(night);
    if (target === null) return { value: null };
    try {
      const [saved, released] = await Promise.all([settings.read(), times.releasedAt(target)]);
      const isOn = isNightOn(isOnByCopy, saved?.settings[AUTO_UPDATE]);
      return { value: nightMissed({ isOn, night, released, now: clock.minute() }) };
    } catch (error: unknown) {
      return { problem: `whether the night update ran is unknown: ${reasonOf(error)}` };
    }
  }

  /** The last night update, or why it could not be read; none without a button. */
  async #lastNight(): Promise<Read<NightRun | null>> {
    if (this.#button === null) return { value: null };
    try {
      return { value: await this.#button.log.last() };
    } catch (error: unknown) {
      return { problem: `the last night update is unknown: ${reasonOf(error)}` };
    }
  }
}
