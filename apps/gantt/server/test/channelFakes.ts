// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Fakes for the update channel (#374): the builds the registry names, and the channel chosen, in memory.
 */
import type { BuildFeed, ChannelStore } from '../src/application/ports.ts';
import type { ChosenChannel } from '../src/application/updatePorts.ts';
import type { Build, Channel } from '../src/domain/channels.ts';
import { TableAnswers } from './tableAnswers.ts';

/** The edge build the fake registry names `edge` by default: 1.4.0 from def5678, built a day after the running one. */
export function makeEdgeBuild(over: Partial<Build> = {}): Build {
  return { version: '1.4.0', build: 'def5678', builtAt: '2026-12-02T10:00:00Z', ...over };
}

/** A build made on the copy's own machine from a changed tree on def0123, a day before the newest edge build. */
export function makeLocalBuild(over: Partial<Build> = {}): Build {
  return { version: '1.4.0', build: 'def0123+changes', builtAt: '2026-12-01T10:00:00Z', ...over };
}

/** Builds by tag from a table (a tag not in it: none), or a failure; each tag asked kept. */
export class FakeBuilds extends TableAnswers<Build> implements BuildFeed {
  /** The build, null when not in the table, or the failure. */
  build(tag: string): Promise<Build | null> {
    return this.answerOf(tag);
  }
}

/** The channel chosen, in memory, or a store that cannot be read. */
export class KeptChannel implements ChannelStore {
  chosen: ChosenChannel | null;
  readonly #failure: Error | null;

  /** A store holding this choice (none by default), or failing every read with this error. */
  constructor(chosen: ChosenChannel | null = null, failure: Error | null = null) {
    this.chosen = chosen;
    this.#failure = failure;
  }

  /** The choice, null before one, or the failure. */
  read(): Promise<ChosenChannel | null> {
    return this.#failure === null ? Promise.resolve(this.chosen) : Promise.reject(this.#failure);
  }

  /** Keep the choice, at a fixed moment. */
  keep(channel: Channel, by: string): Promise<ChosenChannel> {
    this.chosen = { channel, by, at: '2026-12-20T15:00:00Z' };
    return Promise.resolve(this.chosen);
  }
}
