/**
 * The copy's version as Settings shows it, from the server's answer (`GET /api/updates`).
 *
 * @knownIssue design - the shapes are the designer's `VikhaVersion` and `VikhaUpdateInfo` declared in
 * `@vikha/domain` until the vendored design system declares them,
 * project/dialogs/ask-2026-12-12-update-in-settings.json
 */
import type { ServerUpdates, UpdateShown, VersionShown } from '@vikha/domain';

/** What Settings shows of the server's answer: all of it but the problem, which goes to the reporter. */
export function shownVersion(updates: ServerUpdates): VersionShown {
  const { current, build, builtAt, notesUrl, by, latest, guideUrl, update } = updates;
  return {
    current,
    build,
    builtAt,
    ...(notesUrl === undefined ? {} : { notesUrl }),
    ...(by === undefined ? {} : { by }),
    ...(latest === undefined ? {} : { latest }),
    ...(guideUrl === undefined ? {} : { guideUrl }),
    ...(update === undefined ? {} : { update }),
  };
}

/** Whether the update has ended: done, or back on the version before; a running one or none has not. */
export function hasEnded(update: UpdateShown | undefined): boolean {
  return update !== null && update !== undefined && 'outcome' in update;
}
