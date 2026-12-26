// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The command `open-by-name <address> <name>`: this name opens the workspace at this address again, as its owner, though
 * it has its owner's account (#768).
 *
 * @remarks
 * Run on the copy's own machine, by its administrator or their agent, when the account does not get in any more: the
 * sign-in's client was deleted at its provider, which the copy cannot tell. The name is kept among the copy's, so it
 * works for a workspace made by an account too, and holds until the owner passes the sign-in's test in Settings again.
 * It is a line in the workspace's history, by the command. A running copy takes it at the next request.
 *
 * @security the way back in - only for whoever runs commands on the machine the copy is on, and only on a copy on its
 * own machine, where a name is a way in
 */
import { nameGivenBack } from '../domain/ownersAccount.ts';
import { nameAsTyped } from './bodies.ts';
import { namedAt } from './namedWorkspace.ts';
import type { Services, ServedWorkspaces } from './services.ts';

/** The command's name, which is also who changed the workspace in its history. */
const COMMAND = 'open-by-name';

/** How the command is used. */
const USAGE = `usage: node src/main.ts ${COMMAND} <the first part of the workspace's address> <name>`;

/** Where the copy is, and where the command says what it did. */
interface Around {
  readonly isOnOwnMachine: boolean;
  readonly say: (line: string) => void;
}

/** Why no name is given back to this workspace; null when one may be. */
function refusedIn({ workspace }: Services, isOnOwnMachine: boolean): string | null {
  if (!isOnOwnMachine) return 'This copy is on a server, where nobody enters by a name';
  if (workspace.held()?.settings.owner !== undefined) return null;
  return 'This workspace has no owner yet: the first to enter it, by a name too, becomes its owner';
}

/** The name kept, and the owner's in this workspace from now on. */
async function givenBack({ workspace, entry }: Services, typed: string): Promise<string> {
  const { name, email } = await entry.kept(typed);
  const line = { by: COMMAND, comment: '', summary: `Entering by name: given back to ${name}` };
  const { name: opened } = await workspace.edit(nameGivenBack(email), line);
  return `${name} opens ${opened} again, as its owner, until they pass the test of the sign-in in Settings.`;
}

/** `open-by-name <address> <name>`: the name given back, 0; why not said, 1; wrong arguments, 2. */
export async function openByNameCommand(
  args: readonly string[],
  served: ServedWorkspaces,
  { isOnOwnMachine, say }: Around,
): Promise<number> {
  const [address, typed, ...rest] = args;
  const name = nameAsTyped(typed);
  if (address === undefined || name === null || rest.length > 0) {
    say(USAGE);
    return 2;
  }
  const found = await namedAt(served, address);
  if ('why' in found) {
    say(found.why);
    return 1;
  }
  const why = refusedIn(found.services, isOnOwnMachine);
  say(why ?? (await givenBack(found.services, name)));
  return why === null ? 0 : 1;
}
