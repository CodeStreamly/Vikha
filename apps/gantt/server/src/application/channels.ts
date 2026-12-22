// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's update channel (#374): which one it follows, a person's choice of it, and what it offers the copy, by
 * the button and at night.
 *
 * @remarks
 * The channel is the copy's, never a workspace's: its environment (`VIKHA_CHANNEL`) decides it when set, and then
 * Settings shows it locked; otherwise the last choice kept, with who made it; Stable before anyone chose.
 */
import { isNewer, newestRelease, type ChannelShown } from '@vikha/domain';
import {
  channelOf,
  EDGE,
  edgeNightTarget,
  edgeRefusal,
  edgeTag,
  isEdgeTag,
  isNewerBuild,
  isUnpublished,
  type Build,
  type Channel,
} from '../domain/channels.ts';
import { RefusedError } from '../domain/recording.ts';
import { isByHand, nightTarget, updateRefusal, type UpdateProgress } from '../domain/updates.ts';
import type { BuildFeed, ChannelStore } from './ports.ts';

/** The copy's channel: its environment's word (null: none) and where a person's choice is kept. */
export interface ChannelChoice {
  readonly byCopy: Channel | null;
  readonly store: ChannelStore;
}

/** The channel the copy follows now. */
export async function channelNow(choice: ChannelChoice): Promise<Channel> {
  if (choice.byCopy !== null) return choice.byCopy;
  return channelOf(null, (await choice.store.read())?.channel ?? null);
}

/** The channel as Settings shows it: locked by the environment, or chosen by a person, or Stable before any choice. */
export async function channelShown(choice: ChannelChoice): Promise<ChannelShown> {
  if (choice.byCopy !== null) return { value: choice.byCopy, locked: true, by: null, at: null };
  const chosen = await choice.store.read();
  return {
    value: channelOf(null, chosen?.channel ?? null),
    locked: false,
    by: chosen?.by ?? null,
    at: chosen?.at ?? null,
  };
}

/**
 * Keep a person's choice of the channel, with who made it.
 *
 * @throws RefusedError when the copy's environment decides the channel.
 */
export async function chooseChannel(choice: ChannelChoice, channel: Channel, by: string): Promise<ChannelShown> {
  if (choice.byCopy !== null) {
    throw new RefusedError(`this copy's .env sets VIKHA_CHANNEL=${choice.byCopy}, which Settings cannot change`);
  }
  const kept = await choice.store.keep(channel, by);
  return { value: kept.channel, locked: false, by: kept.by, at: kept.at };
}

/** An update a channel offers: the tag to install, whether it needs a person's button, its commit (null: a release). */
export interface Offer {
  readonly version: string;
  readonly manual: boolean;
  readonly build: string | null;
}

/** What an offer is chosen from: the channel, the build running, the tags published and the builds behind them. */
interface Offering {
  readonly channel: Channel;
  readonly running: Build;
  readonly published: readonly string[];
  readonly builds: BuildFeed;
}

/**
 * What the channel offers the copy: on Stable the newest release newer than the running product version, on Edge
 * the newest edge build when it is newer than the running build; null when nothing is newer.
 */
export async function offerOf(offering: Offering): Promise<Offer | null> {
  const { channel, running, published } = offering;
  return channel === 'edge' ? newerEdge(offering) : releaseOffer(running, published);
}

/** The newest release when it is newer than the running product version; else null. */
export function releaseOffer(running: Build, published: readonly string[]): Offer | null {
  const newest = newestRelease(published);
  if (newest === null || !isNewer(newest, running.version)) return null;
  return { version: newest, manual: isByHand(newest, published), build: null };
}

/** The newest edge build when it is published and newer than the running build; else null. */
async function newerEdge(offering: Offering): Promise<Offer | null> {
  const { running, published, builds } = offering;
  const newest = await builds.build(EDGE);
  if (newest === null || !isNewerBuild(newest, running)) return null;
  const tag = edgeTag(newest.build);
  return published.includes(tag) ? { version: tag, manual: isByHand(tag, published), build: newest.build } : null;
}

/**
 * What the copy may install by itself tonight on its channel, or null.
 *
 * @remarks
 * Stable: the newest release before the first one a person must install (`nightTarget`). Edge: the edge build
 * offered, when it is marked for the night and no release before it waits for a person (`edgeNightTarget`). A build
 * made on the copy's own machine is replaced only by a person's button, whatever the night's switch says.
 */
export async function tonightOf(offering: Offering, last: UpdateProgress): Promise<string | null> {
  const { channel, running, published } = offering;
  if (isUnpublished(running)) return null;
  if (channel === 'stable') return nightTarget({ running: running.version, published, last });
  const offer = await offerOf(offering);
  return edgeNightTarget({ offer: offer?.version ?? null, running: running.version, published, last });
}

/** Why an update to the tag may not run over the running build, or null when it may: an edge build or a release. */
export async function refusalOf(tag: string, offering: Omit<Offering, 'channel'>): Promise<string | null> {
  const { running, published, builds } = offering;
  if (!isEdgeTag(tag)) return updateRefusal({ target: tag, running: running.version, published });
  return edgeRefusal({ tag, target: await builds.build(tag), running, published });
}
