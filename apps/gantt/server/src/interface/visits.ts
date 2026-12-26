// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person coming into a workspace (#388): by a sign-in or a name that opens it, by a switch, by making or joining it,
 * and by its address opened for the first time; and its page opened by its owner.
 *
 * @remarks
 * The day is kept, so the list of their workspaces says when they last signed in there; its owner is on its team.
 */
import { placeOwner } from '../application/placingOwner.ts';
import type { SignedIn } from '../application/signInPorts.ts';
import type { Entered } from '../application/workspacePorts.ts';
import type { Services, ServedWorkspaces } from './services.ts';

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

/**
 * This person opened the page of the workspace served: its owner, off its team, is on it from then on.
 *
 * @remarks
 * A place not kept is reported and keeps nobody out.
 */
export async function onTeam({ workspace, reporter }: Services, person: SignedIn): Promise<void> {
  try {
    await placeOwner(workspace, person);
  } catch (error: unknown) {
    reporter.report(error, { action: 'put the owner on the team' });
  }
}
