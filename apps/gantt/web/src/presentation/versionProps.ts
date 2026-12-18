// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp is given about the copy's version: «About Vikha» and «Updates» in Settings, the update button, and
 * the strip that offers a reload when the server runs a newer version than the page.
 */
import { availableOver } from '../application/updates.ts';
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
export type VersionProps = Required<Pick<GanttAppProps, 'version' | 'onUpdate' | 'onUpdateCheck' | 'available'>>;

/** What a person can do from «Updates»: start the update offered, and ask for a newer release now. */
interface VersionActions {
  readonly onUpdate: () => void;
  readonly onCheck: () => Promise<void>;
}

/**
 * The version props for the server's answer (null before it is read), the page as it was built and its actions.
 *
 * @remarks
 * `version.current` is the page's own version, the one GanttApp shows in «About Vikha» and compares `available`
 * with: a server upgraded under an open page runs a newer one, and the strip offers the reload onto it. The build
 * and date beside it are the page's too, so «About Vikha» never puts one version's number beside another's commit;
 * a page built without a stamp (development) shows the server's.
 */
export function versionProps(updates: ServerUpdates | null, page: PageBuild, actions: VersionActions): VersionProps {
  if (updates === null) return { version: null, onUpdate: null, onUpdateCheck: null, available: null };
  const isOffered = updates.by === 'button' && updates.latest !== null && updates.latest !== undefined;
  return {
    version: { ...shownVersion(updates), ...ownStamp(page, updates.current) },
    onUpdate: isOffered ? actions.onUpdate : null,
    onUpdateCheck: actions.onCheck,
    available: availableOver(page.version, updates),
  };
}

/** What of «About Vikha» the page tells itself: its version, and its build and date when it differs and has them. */
function ownStamp(page: PageBuild, server: string): Partial<VikhaVersion> {
  if (page.version === '') return {};
  const isOwnBuild = page.build !== '' && page.version !== server;
  return isOwnBuild ? { current: page.version, build: page.build, builtAt: page.builtAt } : { current: page.version };
}
