/**
 * What GanttApp is given about the copy's version: «About Vikha» and «Updates» in Settings, the update button, and
 * the strip that offers a reload when the server runs a newer version than the page.
 *
 * @knownIssue design - GanttApp's `version`, `onUpdate` and `available` are passed before the vendored design system
 * declares them; its current bundle ignores them until it is taken,
 * project/dialogs/ask-2026-12-12-update-in-settings.json
 */
import { availableOver } from '../application/updates.ts';
import type { Release, ServerUpdates, VersionShown } from '@vikha/domain';
import { shownVersion } from '../application/version.ts';

/** GanttApp's props of the version, as the designer named them. */
export interface VersionProps {
  readonly version: VersionShown | null;
  readonly onUpdate: (() => void) | null;
  readonly available: Release | null;
}

/** The version props for the server's answer (null before it is read), the page's own version and the button. */
export function versionProps(updates: ServerUpdates | null, page: string, onUpdate: () => void): VersionProps {
  if (updates === null) return { version: null, onUpdate: null, available: null };
  return {
    version: shownVersion(updates),
    onUpdate: updates.by === 'button' && updates.latest !== null && updates.latest !== undefined ? onUpdate : null,
    available: page === '' ? null : availableOver(page, updates),
  };
}
