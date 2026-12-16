// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp is given about the copy's version: «About Vikha» and «Updates» in Settings, the update button, and
 * the strip that offers a reload when the server runs a newer version than the page.
 */
import { availableOver } from '../application/updates.ts';
import type { ServerUpdates } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { shownVersion } from '../application/version.ts';

/** GanttApp's props of the version, each given: null where there is nothing to show or do. */
export type VersionProps = Required<Pick<GanttAppProps, 'version' | 'onUpdate' | 'available'>>;

/**
 * The version props for the server's answer (null before it is read), the page's own version and the button.
 *
 * @remarks
 * `version.current` is the page's own version, the one GanttApp shows in «About Vikha» and compares `available`
 * with: a server upgraded under an open page runs a newer one, and the strip offers the reload onto it.
 */
export function versionProps(updates: ServerUpdates | null, page: string, onUpdate: () => void): VersionProps {
  if (updates === null) return { version: null, onUpdate: null, available: null };
  return {
    version: { ...shownVersion(updates), current: page === '' ? updates.current : page },
    onUpdate: updates.by === 'button' && updates.latest !== null && updates.latest !== undefined ? onUpdate : null,
    available: page === '' ? null : availableOver(page, updates),
  };
}
