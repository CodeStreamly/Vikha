// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person's choices about the copy's updates need from outside: the builds published, the channel chosen and the
 * switch of the night updates; `ports.ts` hands them on.
 */
import type { Build, Channel } from '../domain/channels.ts';

/** The builds of the product's image, as the registry says them. */
export interface BuildFeed {
  /**
   * The build a tag names (`edge`, `edge-1a2b3c4`, `0.9.0`); null when no such tag is published or its image does not
   * say its build; rejects with a readable reason when the registry cannot be read.
   */
  build(tag: string): Promise<Build | null>;
}

/** The channel a person chose for the copy, who chose it and when (ISO 8601). */
export interface ChosenChannel {
  readonly channel: Channel;
  readonly by: string;
  readonly at: string;
}

/** Where the copy keeps its channel: one choice for the whole copy, never a workspace's. */
export interface ChannelStore {
  /** The last choice; null before anyone chose. */
  read(): Promise<ChosenChannel | null>;
  /** Keep a choice in place of the last, with who made it; answers it with the moment it was kept. */
  keep(channel: Channel, by: string): Promise<ChosenChannel>;
}

/** Where the copy keeps the switch of its night updates: one for the whole copy, never a workspace's. */
export interface NightSwitchStore {
  /** Whether it was last turned on; null before anyone turned it. */
  read(): Promise<boolean | null>;
  /** Keep a turn in place of the last, with who turned it. */
  keep(isOn: boolean, by: string): Promise<void>;
}
