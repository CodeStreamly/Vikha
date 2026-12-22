// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Fakes for updates: the registry's releases, the updater, the upgrade's steps and the copy's version, in memory.
 */
import type { NightRun, ServerUpdates, Settings } from '@vikha/domain';
import type {
  BuildFeed,
  ChannelStore,
  Clock,
  ErrorReporter,
  NightLog,
  ReleaseFeed,
  ReleaseTimes,
  RunningVersion,
  SettingsStore,
  Updater,
  Upgrade,
  UpgradeEnd,
} from '../src/application/ports.ts';
import type { ButtonCopy, RunningCopy } from '../src/application/updates.ts';
import type { UpdateRunner } from '../src/application/updating.ts';
import type { Channel } from '../src/domain/channels.ts';
import { FakeBuilds, KeptChannel } from './channelFakes.ts';
import { TableAnswers } from './tableAnswers.ts';
import { IDLE, type UpdateProgress } from '../src/domain/updates.ts';

/** The copy the tests run: 1.4.0, built from abc1234. */
export const RUNNING: RunningCopy = {
  version: '1.4.0',
  build: 'abc1234',
  builtAt: '2026-12-01T10:00:00Z',
  notesBase: 'https://example.test/releases/vikha-v',
  commitBase: 'https://example.test/commit/',
  guideUrl: 'https://example.test/guide',
};

/** A progress of an update from 1.4.0 to the target. */
export function progressOf(over: Partial<UpdateProgress> & Pick<UpdateProgress, 'state'>): UpdateProgress {
  return { target: '1.5.0', from: '1.4.0', step: null, lines: [], ...over };
}

/** What Settings is told about the running copy with the button and 1.10.0 newest; `over` changes some of it. */
export function statusOf(over: Partial<ServerUpdates> = {}): ServerUpdates {
  return {
    current: '1.4.0',
    build: 'abc1234',
    builtAt: '2026-12-01T10:00:00Z',
    notesUrl: 'https://example.test/releases/vikha-v1.4.0',
    by: 'button',
    latest: { version: '1.10.0', notesUrl: 'https://example.test/releases/vikha-v1.10.0', manual: false },
    guideUrl: 'https://example.test/guide',
    update: null,
    night: { locked: false, last: null, missed: null },
    channel: { value: 'stable', locked: false, by: null, at: null },
    problem: null,
    ...over,
  };
}

/** The tags the fake registry publishes: releases on both sides of 1.4.0, 1.10.0 marked for the night, other tags. */
export const PUBLISHED = ['1.3.0', '1.4.0', '1.5.0', '1.10.0', 'latest', '1.10.0-updater', '1.10.0-night'] as const;

/** Releases from a list, or a failure. */
export class FakeReleases implements ReleaseFeed {
  asked = 0;
  checked = 0;
  readonly #answer: readonly string[] | Error;

  /** A registry publishing these tags, or failing with this error. */
  constructor(answer: readonly string[] | Error = PUBLISHED) {
    this.#answer = answer;
  }

  /** The tags, or the failure; each call counted. */
  versions(): Promise<readonly string[]> {
    this.asked += 1;
    return this.#given();
  }

  /** The same, asked of the registry now; each such call counted apart. */
  checkNow(): Promise<readonly string[]> {
    this.checked += 1;
    return this.#given();
  }

  #given(): Promise<readonly string[]> {
    return this.#answer instanceof Error ? Promise.reject(this.#answer) : Promise.resolve(this.#answer);
  }
}

/** An updater that starts whatever it is asked, or refuses, or cannot be reached. */
export class FakeUpdater implements Updater {
  readonly started: string[] = [];
  readonly #failure: Error | null;

  /** An updater answering, or failing every call with this error. */
  constructor(failure: Error | null = null) {
    this.#failure = failure;
  }

  /** Started, or the failure. */
  start(version: string): Promise<UpdateProgress> {
    if (this.#failure !== null) return Promise.reject(this.#failure);
    this.started.push(version);
    return Promise.resolve(progressOf({ state: 'running', target: version }));
  }

  /** The last start's progress at its backup, idle before one, or the failure. */
  progress(): Promise<UpdateProgress> {
    if (this.#failure !== null) return Promise.reject(this.#failure);
    const target = this.started.at(-1);
    return Promise.resolve(target === undefined ? IDLE : progressOf({ state: 'running', target, step: 'backup' }));
  }
}

/** Steps that say their lines and end as told, or cannot start at all. */
export class FakeUpgrade implements Upgrade {
  readonly ran: string[] = [];
  readonly #end: UpgradeEnd | Error;

  /** Steps ending this way. */
  constructor(end: UpgradeEnd | Error = 'done') {
    this.#end = end;
  }

  /** Say the steps as upgrade.sh does, then end. */
  run(version: string, say: (line: string) => void): Promise<UpgradeEnd> {
    this.ran.push(version);
    if (this.#end instanceof Error) return Promise.reject(this.#end);
    say('upgrade: step download');
    say(`upgrade: pulling ${version}`);
    say('upgrade: step backup');
    say(`upgrade: ${this.#end}`);
    return Promise.resolve(this.#end);
  }
}

/** What the updater's runner works with: these releases and steps, no builds published, the copy on 1.4.0. */
export function makeRunnerPorts(
  feed: ReleaseFeed,
  upgrade: Upgrade,
  reporter: ErrorReporter,
): ConstructorParameters<typeof UpdateRunner>[0] {
  return { feed, builds: new FakeBuilds(), own: RUNNING, running: new FixedVersion(), upgrade, reporter };
}

/** The copy's version, fixed. */
export class FixedVersion implements RunningVersion {
  readonly #version: string;

  /** A copy running this version. */
  constructor(version = RUNNING.version) {
    this.#version = version;
  }

  /** The version. */
  read(): Promise<string> {
    return Promise.resolve(this.#version);
  }
}

/** The night updates started, in memory, or a log that cannot be read. */
export class KeptNightRuns implements NightLog {
  readonly runs: NightRun[] = [];
  readonly #failure: Error | null;

  /** A log holding these runs, or failing every read with this error. */
  constructor(runs: readonly NightRun[] = [], failure: Error | null = null) {
    this.runs.push(...runs);
    this.#failure = failure;
  }

  /** The last run kept, null before one, or the failure. */
  last(): Promise<NightRun | null> {
    return this.#failure === null ? Promise.resolve(this.runs.at(-1) ?? null) : Promise.reject(this.#failure);
  }

  /** Keep the run. */
  keep(run: NightRun): Promise<void> {
    this.runs.push(run);
    return Promise.resolve();
  }
}

/** A clock stopped at a minute of the team's day. */
export function clockAt(minute: string): Clock {
  return { today: () => minute.slice(0, 10), minute: () => minute };
}

/** Settings as saved, or none saved yet. */
export function fakeSettings(saved: Settings | null): SettingsStore {
  const kept = saved === null ? null : { settings: saved, version: 1 };
  return { read: () => Promise.resolve(kept), keep: () => Promise.reject(new Error('not kept here')) };
}

/** When releases came out, from a table (a release not in it: not said), or a failure. */
export class KnownReleaseTimes extends TableAnswers<string> implements ReleaseTimes {
  /** The minute, null when not in the table, or the failure; each version asked kept. */
  releasedAt(version: string): Promise<string | null> {
    return this.answerOf(version);
  }
}

/** What a test changes of the button. */
interface ButtonOver {
  readonly log?: NightLog;
  readonly isOnByCopy?: boolean | null;
  readonly saved?: Settings | null;
  readonly times?: ReleaseTimes;
  readonly now?: string;
  readonly byCopy?: Channel | null;
  readonly channels?: ChannelStore;
  readonly builds?: BuildFeed;
}

/**
 * The copy's button: this updater, these night runs, the copy's own word on night updates (null: none), the shared
 * settings, when releases came out (none said by default), now, the channel (Stable, none chosen by default) and the
 * builds published (none by default).
 */
export function buttonOf(updater: Updater, over: ButtonOver = {}): ButtonCopy {
  return {
    updater,
    log: over.log ?? new KeptNightRuns(),
    isOnByCopy: over.isOnByCopy ?? null,
    settings: fakeSettings(over.saved ?? null),
    times: over.times ?? new KnownReleaseTimes(),
    clock: clockAt(over.now ?? '2026-12-17T09:00'),
    channel: { byCopy: over.byCopy ?? null, store: over.channels ?? new KeptChannel() },
    builds: over.builds ?? new FakeBuilds(),
  };
}
