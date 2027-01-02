// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as the copy runs on them, for its settings window: its name, tracker, time zone,
 * public holidays, team, AI, automations and where problems go (Vikha's developers on GitHub until the owner chooses), which every
 * member reads on its own too.
 *
 * @remarks
 * The tracker's token never leaves, only whether one is set.
 * Of the team only those the person is told of go to them (`domain/seatsSeen.ts`). Where the copy's environment sets a
 * value (a workspace drafted from it), the view shows the environment's value, the one the copy runs on, and names the
 * part as fixed.
 *
 * @security every member who reads the settings - of a token only whether there is one leaves, and a person or an
 * automation they are not told of is left out
 */
import {
  FIXED_PARTS,
  USUAL_PROBLEMS,
  type WorkspacePerson,
  type WorkspaceProblems,
  type WorkspaceView,
} from '@vikha/domain';
import { mailboxOf } from '../domain/enteredNames.ts';
import { holdsExample } from '../domain/example.ts';
import { isSeatTold } from '../domain/seatsSeen.ts';
import { settingsRunning, type Fixed } from '../domain/settingsRunning.ts';
import { automationsSeen } from '../domain/settingsSeen.ts';
import type { Team } from '../domain/team.ts';
import type { Workspace } from '../domain/workspace.ts';
import type { Asker } from './author.ts';

/** What the view reads of the copy: the workspace held now, the team it runs on, what its environment sets. */
interface HeldCopy {
  held(): Workspace | null;
  team(): Promise<Team>;
  parts(): { readonly fixed: Fixed };
}

/** Where problems go in the workspace held now: the owner's choice, Vikha's developers on GitHub until there is one. */
export function problemsIn(copy: Pick<HeldCopy, 'held'>): WorkspaceProblems {
  return copy.held()?.settings.problems ?? USUAL_PROBLEMS;
}

/** A person of the team as the settings list them: by their address, empty for one who has none of their own. */
function personShown({ id, name, email }: Team['members'][number]): WorkspacePerson {
  return { id, name, email: mailboxOf(email) ?? '' };
}

/** The workspace's settings as the copy runs on them, as this person may see them; null in an empty copy. */
export async function workspaceView(copy: HeldCopy, { rights }: Pick<Asker, 'rights'>): Promise<WorkspaceView | null> {
  const workspace = copy.held();
  if (workspace === null) return null;
  const { fixed } = copy.parts();
  const running = settingsRunning(workspace, fixed);
  const team = await copy.team();
  return {
    ...running,
    address: workspace.address,
    tracker: { ...running.tracker, tokenSet: fixed.token !== undefined || workspace.secrets.trackerToken !== '' },
    timezone: team.timezone,
    team: team.members.filter(({ id, email }) => isSeatTold(rights, { email, person: id })).map(personShown),
    automations: automationsSeen(workspace.settings.automations ?? [], rights),
    fixed: FIXED_PARTS.filter((part) => fixed[part] !== undefined),
    example: holdsExample(workspace.settings),
  };
}
