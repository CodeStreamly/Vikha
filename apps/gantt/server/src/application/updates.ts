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
import { isNewer, newestRelease, type UpdateShown } from '@vikha/domain';
import { RefusedError } from '../domain/recording.ts';
import { IDLE, shownUpdate, updateRefusal, type UpdateProgress } from '../domain/updates.ts';
import type { ReleaseFeed, Updater } from './ports.ts';

/** How this copy is updated: by the button (it has an updater) or by a command run in its folder. */
type UpdateWay = 'button' | 'command';

/** A release and its notes. */
interface Release {
  readonly version: string;
  readonly notesUrl: string;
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
  readonly #updater: Updater | null;

  /** The service over the copy, the registry's releases, and the updater (null when the copy has none). */
  constructor(copy: RunningCopy, feed: ReleaseFeed, updater: Updater | null) {
    this.#copy = copy;
    this.#feed = feed;
    this.#updater = updater;
  }

  /** The version running, a newer release if there is one, how to update and how the last update went. */
  async status(): Promise<UpdateStatus> {
    const [found, progress] = await Promise.all([this.#latest(), this.#progress()]);
    const latest = valueOf(found, null);
    const problems = [found, progress].flatMap((read) => ('problem' in read ? [read.problem] : []));
    const { version, build, builtAt, notesBase, guideUrl } = this.#copy;
    return {
      current: version,
      build,
      builtAt,
      notesUrl: `${notesBase}${version}`,
      by: this.#updater === null ? 'command' : 'button',
      latest:
        latest !== null && isNewer(latest, version) ? { version: latest, notesUrl: `${notesBase}${latest}` } : null,
      guideUrl,
      update: shownUpdate(valueOf(progress, IDLE)),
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
    if (this.#updater === null) {
      throw new RefusedError(`this copy is updated by command, in its folder: bash upgrade.sh ${version}`);
    }
    const published = await this.#feed.versions();
    const refusal = updateRefusal({ target: version, running: this.#copy.version, published });
    if (refusal !== null) throw new RefusedError(refusal);
    return this.#updater.start(version);
  }

  /** The newest release, or why the registry could not be read. */
  async #latest(): Promise<Read<string | null>> {
    try {
      return { value: newestRelease(await this.#feed.versions()) };
    } catch (error: unknown) {
      return { problem: `the newest release is unknown: ${reasonOf(error)}` };
    }
  }

  /** The updater's progress, or why it could not be read; idle without an updater. */
  async #progress(): Promise<Read<UpdateProgress>> {
    if (this.#updater === null) return { value: IDLE };
    try {
      return { value: await this.#updater.progress() };
    } catch (error: unknown) {
      return { problem: `the updater did not answer: ${reasonOf(error)}` };
    }
  }
}
