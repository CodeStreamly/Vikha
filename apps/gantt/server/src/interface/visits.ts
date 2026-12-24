// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person coming into a workspace (#388): by a sign-in or a name that opens it, by a switch, by making or joining it,
 * and by its address opened for the first time.
 *
 * @remarks
 * The day is kept, so the list of their workspaces says when they last signed in there.
 */
import type { Entered } from '../application/workspacePorts.ts';
import type { ServedWorkspaces } from './services.ts';

/**
 * Keep that the person with this email came into this workspace now; nothing for none.
 *
 * @remarks
 * A day not kept is reported and keeps nobody out.
 */
export async function cameInto(
  served: ServedWorkspaces,
  workspace: Pick<Entered, 'id'> | null,
  email: string,
): Promise<void> {
  if (workspace === null) return;
  try {
    await served.switcher.cameIn(workspace.id, email);
  } catch (error: unknown) {
    served.first().reporter.report(error, { action: 'keep the day a person came into a workspace' });
  }
}
