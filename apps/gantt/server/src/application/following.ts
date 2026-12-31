// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What runs on a schedule follows: the plan and zone of whichever workspace the copy holds at each call. */
import { heldParts } from './copyParts.ts';
import type { CopyWorkspace } from './workspace.ts';

/** What runs on a schedule reads through: the plan's refresh and last pull, and the time zone, of the workspace held. */
interface Following {
  readonly refresh: () => Promise<unknown>;
  readonly pulledAt: () => Promise<string>;
  readonly zone: () => string;
}

/**
 * The plan and zone of whichever workspace the copy holds at each call, so a change reaches the schedules at once.
 *
 * @remarks
 * A refresh first makes sure of the workspace, as a request does: another server may have changed what is read for it.
 */
export function following(copy: CopyWorkspace): Following {
  const { plans, zone } = heldParts(copy);
  const refresh = async (): Promise<unknown> => {
    await copy.heldAsKept();
    return plans.refresh();
  };
  return { ...plans, refresh, zone };
}
