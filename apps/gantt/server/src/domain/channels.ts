// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A copy's update channel: Stable follows the released versions, Edge every build of the main line (#374).
 *
 * @remarks
 * An edge build is published as `edge-<short commit>` (and `edge` names the newest), beside the releases' tags. Its
 * tag holds no order, so «newer» is judged from the builds themselves: another commit, built later, from a product
 * version not older than the running one. The commit alone cannot order two builds (a copy has no history to walk),
 * and the moment alone could not tell a build of an older commit that finished late; the product version keeps an
 * edge build from before a release from ever counting as newer than that release.
 *
 * An edge build that may go in at night carries `edge-<short commit>-night`, as a release does: the edge workflow
 * pushes it only when no commit since the last release is marked breaking, so an edge build past a breaking change
 * waits for a person's button, as a breaking release does.
 *
 * A build made on the copy's own machine (`scripts/checks/try_in_copy.py`, #400) is tagged `local`, which no registry
 * knows. It says what it was built from as every build does, its commit marked after a `+` (`1a2b3c4+changes`), which
 * no published build has: a person's button brings it to a release or an edge build newer than that, the night nothing.
 */
import { isNewer } from '@vikha/domain';
import { isByHand, newerReleases, type UpdateProgress } from './updates.ts';

/** The channel a copy follows. */
export type Channel = 'stable' | 'edge';

/** The channels, in the order Settings lists them. */
const CHANNELS: readonly Channel[] = ['stable', 'edge'];

/** The tag that names the newest edge build. */
export const EDGE = 'edge';

/** The tag of a build made on the copy's own machine, never published. */
export const LOCAL = 'local';

/** An edge build's own tag: `edge-` and its short commit. */
const EDGE_TAG = /^edge-([0-9a-f]{7,40})$/u;

/**
 * A build of the image: its product version, the short commit (marked after a `+` when it was made on the copy's own
 * machine), and when it was built (ISO 8601).
 */
export interface Build {
  readonly version: string;
  readonly build: string;
  readonly builtAt: string;
}

/** The channel a text names, or null when it names none. */
export function channelIn(text: string): Channel | null {
  return CHANNELS.find((channel) => channel === text) ?? null;
}

/** The channel the copy follows: its environment's word, else the choice kept, else Stable. */
export function channelOf(byCopy: Channel | null, chosen: Channel | null): Channel {
  return byCopy ?? chosen ?? 'stable';
}

/** An edge build's tag. */
export function edgeTag(build: string): string {
  return `${EDGE}-${build}`;
}

/** Whether a tag is an edge build's own: `edge-1a2b3c4`. */
export function isEdgeTag(tag: string): boolean {
  return EDGE_TAG.test(tag);
}

/** Whether a build was made on the copy's own machine and never published: its commit carries a mark. */
export function isUnpublished({ build }: Build): boolean {
  return build.includes('+');
}

/**
 * Whether a build is newer than the running one: another commit, built later, from a product version not older.
 *
 * @remarks
 * A moment that does not read (empty, or not ISO) is never later than anything, so such a build is never offered.
 */
export function isNewerBuild(candidate: Build, running: Build): boolean {
  if (candidate.build === '' || candidate.build === running.build) return false;
  if (isNewer(running.version, candidate.version)) return false;
  return Date.parse(candidate.builtAt) > Date.parse(running.builtAt);
}

/** Why the button may not start this tag on the channel, or null: an edge build is started on Edge only. */
export function channelRefusal(tag: string, channel: Channel): string | null {
  return isEdgeTag(tag) && channel !== 'edge' ? `${tag} is an edge build, and this copy follows Stable` : null;
}

/** What an update to a tag is checked against: the build it names, the running build and the tags published. */
interface BuildCheck {
  readonly tag: string;
  /** The build the tag names; null when the registry has none. */
  readonly target: Build | null;
  readonly running: Build;
  readonly published: readonly string[];
}

/**
 * Why the update to an edge build may not run, or null when it is a published edge build newer than the running one.
 */
export function edgeRefusal(check: BuildCheck): string | null {
  const { tag, target, running, published } = check;
  if (!isEdgeTag(tag) || !published.includes(tag) || target === null) return `${tag} is not a published edge build`;
  if (!isNewerBuild(target, running)) return `${tag} is not newer than the running build ${running.build}`;
  return null;
}

/** What tonight's edge update is chosen from: the build offered (its tag, null: none), the tags, the last run. */
interface EdgeNight {
  readonly offer: string | null;
  /** The running build's product version. */
  readonly running: string;
  readonly published: readonly string[];
  readonly last: UpdateProgress;
}

/**
 * The edge build a copy may install by itself tonight, or null.
 *
 * @remarks
 * Only one marked for the night, and only when no release newer than the running version waits for a person: the
 * build's mark speaks of the changes since the last release alone, so a copy from before a breaking release would
 * jump over it. Nothing starts while an update runs, and a build that rolled back or failed is not tried again by
 * itself.
 */
export function edgeNightTarget(night: EdgeNight): string | null {
  const { offer, running, published, last } = night;
  if (offer === null || last.state === 'running' || isByHand(offer, published)) return null;
  if (newerReleases(running, published).some((release) => isByHand(release, published))) return null;
  const isFailed = last.state === 'rolledBack' || last.state === 'failed';
  return isFailed && last.target === offer ? null : offer;
}
