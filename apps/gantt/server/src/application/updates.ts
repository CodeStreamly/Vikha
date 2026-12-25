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
import type { ChannelShown, NightRun } from '@vikha/domain';
import { channelRefusal, edgeTag, type Channel } from '../domain/channels.ts';
import { RefusedError } from '../domain/recording.ts';
import { IDLE, nightMissed, nightShown, shownUpdate, type UpdateProgress } from '../domain/updates.ts';
import {
  channelNow,
  channelShown,
  chooseChannel,
  offerOf,
  refusalOf,
  releaseOffer,
  tonightOf,
  type Offer,
} from './channels.ts';
import { nightNow, turnNight } from './nightSwitch.ts';
import type { ReleaseFeed } from './ports.ts';
import { messageOf } from './refresh.ts';
import {
  readOf,
  valueOf,
  type ButtonCopy,
  type Read,
  type Release,
  type RunningCopy,
  type UpdateStatus,
} from './updateStatus.ts';

export type { ButtonCopy, RunningCopy } from './updateStatus.ts';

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
      throw new Error(`the releases could not be read: ${messageOf(error)}`, { cause: error });
    }
    return this.status();
  }

  /** The version running, what its channel offers, how to update, the night updates, the channel and the last update. */
  async status(): Promise<UpdateStatus> {
    const [found, progress, last, channel, isOn] = await Promise.all([
      this.#published(),
      this.#progress(),
      this.#lastNight(),
      this.#channel(),
      this.#isNightOn(),
    ]);
    const published = valueOf(found, null);
    const [latest, missed] = await Promise.all([
      this.#latest(published, valueOf(channel, null)?.value ?? 'stable'),
      this.#missed(published, valueOf(progress, null), valueOf(isOn, null)),
    ]);
    const reads = [found, progress, last, channel, isOn, latest, missed];
    const problems = reads.flatMap((read) => ('problem' in read ? [read.problem] : []));
    const { version, build, builtAt, notesBase, guideUrl } = this.#copy;
    const isLocked = this.#button !== null && this.#button.night.byCopy !== null;
    const nights = { isLocked, isOn: valueOf(isOn, null), last: valueOf(last, null), missed: valueOf(missed, null) };
    return {
      current: version,
      build,
      builtAt,
      notesUrl: `${notesBase}${version}`,
      guideUrl,
      by: this.#button === null ? 'command' : 'button',
      latest: valueOf(latest, null),
      update: shownUpdate(valueOf(progress, IDLE)),
      night: this.#button === null ? null : nightShown({ ...nights, running: [version, edgeTag(build)] }),
      channel: valueOf(channel, null),
      problem: problems.join('; ') || null,
    };
  }

  /**
   * Start the update to the version (a release, or an edge build's tag) through the updater.
   *
   * @throws RefusedError when the copy has no updater, the version is an edge build on a copy that follows Stable, or
   * it is not a published release or edge build newer than the running one.
   */
  async start(version: string): Promise<UpdateProgress> {
    if (this.#button === null) {
      throw new RefusedError(`this copy is updated by command, in its folder: bash upgrade.sh ${version}`);
    }
    const { channel, builds } = this.#button;
    const published = await this.#feed.versions();
    const refusal =
      channelRefusal(version, await channelNow(channel)) ??
      (await refusalOf(version, { running: this.#copy, published, builds }));
    if (refusal !== null) throw new RefusedError(refusal);
    return this.#button.updater.start(version);
  }

  /**
   * Keep a person's choice of the channel; the next check follows it.
   *
   * @throws RefusedError when the copy has no updater, or its environment decides the channel.
   */
  async choose(channel: Channel, by: string): Promise<ChannelShown> {
    if (this.#button === null) throw new RefusedError('this copy is updated by command: it has no channel to choose');
    return chooseChannel(this.#button.channel, channel, by);
  }

  /**
   * Keep a person's turn of the night updates, for the whole copy; the next night follows it, and they are answered as
   * Settings shows them.
   *
   * @throws RefusedError when the copy has no updater, or its environment decides them.
   */
  async turnNight(isOn: boolean, by: string): Promise<UpdateStatus['night']> {
    if (this.#button === null) throw new RefusedError('this copy is updated by command: it has no night updates');
    await turnNight(this.#button.night, isOn, by);
    return (await this.status()).night;
  }

  /** What the copy's channel offers, with its notes (a release's, an edge build's commit); or why it is unknown. */
  async #latest(published: readonly string[] | null, channel: Channel): Promise<Read<Release | null>> {
    if (published === null) return { value: null };
    const button = this.#button;
    const offered = await readOf(async () => {
      if (button === null) return releaseOffer(this.#copy, published);
      return offerOf({ channel, running: this.#copy, published, builds: button.builds });
    }, 'the newest edge build is unknown');
    return 'value' in offered ? { value: this.#withNotes(offered.value) } : offered;
  }

  /** The offer with its notes: a release's page, or an edge build's commit; null for none. */
  #withNotes(offer: Offer | null): Release | null {
    if (offer === null) return null;
    const { notesBase, commitBase } = this.#copy;
    const notesUrl = offer.build === null ? `${notesBase}${offer.version}` : `${commitBase}${offer.build}`;
    return { version: offer.version, notesUrl, manual: offer.manual };
  }

  /** The tags published, or why the registry could not be read. */
  #published(): Promise<Read<readonly string[]>> {
    return readOf(() => this.#feed.versions(), 'the newest release is unknown');
  }

  /** The updater's progress, or why it could not be read; idle without one. */
  #progress(): Promise<Read<UpdateProgress>> {
    const button = this.#button;
    return readOf(async () => (button === null ? IDLE : button.updater.progress()), 'the updater did not answer');
  }

  /** The channel as Settings shows it, or why it could not be read; none without a button. */
  #channel(): Promise<Read<ChannelShown | null>> {
    const button = this.#button;
    return readOf(async () => (button === null ? null : channelShown(button.channel)), 'the update channel is unknown');
  }

  /**
   * What a night update on the copy's channel missed, or why that could not be read; none without a button, or when
   * the releases, the updater or the switch could not be read (nothing is claimed then).
   */
  async #missed(
    published: readonly string[] | null,
    last: UpdateProgress | null,
    isOn: boolean | null,
  ): Promise<Read<string | null>> {
    if (this.#button === null || published === null || last === null || isOn === null) return { value: null };
    const { times, clock, builds } = this.#button;
    try {
      const channel = await channelNow(this.#button.channel);
      const target = await tonightOf({ channel, running: this.#copy, published, builds }, last);
      if (target === null) return { value: null };
      const released = await times.releasedAt(target);
      return { value: nightMissed({ isOn, target, released, now: clock.minute() }) };
    } catch (error: unknown) {
      return { problem: `whether the night update ran is unknown: ${messageOf(error)}` };
    }
  }

  /** Whether night updates are on, or why that could not be read; none without a button. */
  #isNightOn(): Promise<Read<boolean | null>> {
    const button = this.#button;
    return readOf(
      async () => (button === null ? null : nightNow(button.night)),
      'whether night updates are on is unknown',
    );
  }

  /** The last night update, or why it could not be read; none without a button. */
  #lastNight(): Promise<Read<NightRun | null>> {
    const button = this.#button;
    return readOf(async () => (button === null ? null : button.log.last()), 'the last night update is unknown');
  }
}
