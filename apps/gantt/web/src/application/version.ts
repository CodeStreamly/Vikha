// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's version as Settings shows it, from the server's answer (`GET /api/updates`).
 */
import type { ServerUpdates, UpdateShown } from '@vikha/domain';
import type { VikhaUpdateInfo, VikhaVersion } from '../../../design-system/index.d.ts';

/** What Settings shows of the server's answer: all of it but the problem, which goes to the reporter. */
export function shownVersion(updates: ServerUpdates): VikhaVersion & VikhaUpdateInfo {
  const { problem, ...shown } = updates;
  return shown;
}

/** Whether the update has ended: done, or back on the version before; a running one or none has not. */
export function hasEnded(update: UpdateShown | undefined): boolean {
  return update !== null && update !== undefined && 'outcome' in update;
}
