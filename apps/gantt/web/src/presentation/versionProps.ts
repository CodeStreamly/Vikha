// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp is given about the copy's version: «About Vikha» and «Updates» in Settings, the update button, and
 * the strip that offers a reload when the server runs a newer version than the page.
 */
import type { Presence, Pulse } from '../application/changes.ts';
import { availableOver, type UpdateActions } from '../application/updates.ts';
import type { ServerUpdates } from '@vikha/domain';
import type { GanttAppProps, VikhaVersion } from '../../../design-system/index.d.ts';
import { shownVersion } from '../application/version.ts';

/** The page as it was built: the product's version, the commit and the moment, empty when the build was not stamped. */
export interface PageBuild {
  readonly version: string;
  readonly build: string;
  readonly builtAt: string;
}

/** GanttApp's props of the version, each given: null where there is nothing to show or do. */
export type VersionProps = Required<
  Pick<GanttAppProps, 'version' | 'onUpdate' | 'onUpdateCheck' | 'onUpdateChannel' | 'copy' | 'available'>
>;

/** The props of what a person does about the updates. */
type ActionProps = Pick<VersionProps, 'onUpdate' | 'onUpdateCheck' | 'onUpdateChannel' | 'copy'>;

/** Nothing to do about them: they are not read yet. */
const NOTHING_TO_DO: ActionProps = { onUpdate: null, onUpdateCheck: null, onUpdateChannel: null, copy: null };

/** Nothing to do about them for this person: somebody else runs the copy, so its night switch is only read too. */
const NOT_THEIRS: ActionProps = { ...NOTHING_TO_DO, copy: { admin: false } };

/** The actions as GanttApp takes them, the update itself only when one is offered. */
function actionProps({ onUpdate, onCheck, onChannel }: UpdateActions, isOffered: boolean): ActionProps {
  return {
    ...NOTHING_TO_DO,
    onUpdate: isOffered ? onUpdate : null,
    onUpdateCheck: onCheck,
    onUpdateChannel: onChannel,
  };
}

/**
 * The version props for the server's answer (null before it is read), the page as it was built and its actions; null
 * for whoever the copy's updates are not for, who are shown the version and nothing to do.
 *
 * @remarks
 * `version.current` is the page's own version, the one GanttApp shows in «About Vikha» and compares `available`
 * with: a server upgraded under an open page runs a newer one, and the strip offers the reload onto it. The build
 * and date beside it are the page's too, so «About Vikha» never puts one version's number beside another's commit;
 * a page built without a stamp (development) shows the server's.
 */
export function versionProps(
  updates: ServerUpdates | null,
  page: PageBuild,
  actions: UpdateActions | null,
): VersionProps {
  if (updates === null) return { version: null, ...(actions === null ? NOT_THEIRS : NOTHING_TO_DO), available: null };
  const isOffered = updates.by === 'button' && updates.latest !== null && updates.latest !== undefined;
  return {
    version: { ...shownVersion(updates), ...ownStamp(page, updates.current) },
    ...(actions === null ? NOT_THEIRS : actionProps(actions, isOffered)),
    available: availableOver(page.version, updates),
  };
}

/** How often an open page asks about versions: every five minutes, as long as the server keeps the release list. */
const CHECK_MS = 300_000;

/**
 * Read what the server runs now, and again as long as the page is open: every so often, and each time the person comes
 * back to it.
 *
 * @remarks
 * A hidden page's timer slows down, and stops with the computer asleep, so the page they come back to may have asked
 * long ago.
 */
export function followVersions(
  { presence, pulse }: { readonly presence: Presence; readonly pulse: Pulse },
  versions: { read(): Promise<unknown> },
): void {
  void versions.read();
  pulse.every(CHECK_MS, () => void versions.read());
  presence.watch(() => {
    if (presence.isShown()) void versions.read();
  });
}

/** What of «About Vikha» the page tells itself: its version, and its build and date when it differs and has them. */
function ownStamp(page: PageBuild, server: string): Partial<VikhaVersion> {
  if (page.version === '') return {};
  const isOwnBuild = page.build !== '' && page.version !== server;
  return isOwnBuild ? { current: page.version, build: page.build, builtAt: page.builtAt } : { current: page.version };
}
