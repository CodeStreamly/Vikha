// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person signed in, as GanttApp shows them: who enters changes, and the workspace switcher that lists every
 * workspace this browser entered and holds «Add»; the person's own menu holds «Sign out».
 */
import type { GanttAppProps, PressHow, Workspace } from '../../../design-system/index.d.ts';
import { ownRow } from '../application/members.ts';
import type { SignedInPerson } from '../application/session.ts';
import type { WorkspaceRow } from '../application/workspaces.ts';
import type { SwitcherHere } from './switcher.ts';

/** The person signed in, as the page shows them: who they are in the team, where, and how they leave. */
export interface SignedInHere {
  /** Their name: the one typed on a local copy, or the account's. */
  readonly name: string;
  /** Their account's photo; null when it has none, or they entered by name. */
  readonly picture: string | null;
  /** Who enters changes; null when the team lists nobody with their email, so GanttApp asks. */
  readonly member: string | null;
  /** Their account's address; null when they entered by name. */
  readonly email: string | null;
  /** Their role in the workspace open, as the server says it. */
  readonly role: 'owner' | 'member';
  /** What they may see and change there. */
  readonly rights: SignedInPerson['rights'];
  /** That they make projects; absent for one who may not. */
  readonly newProjects?: SignedInPerson['newProjects'];
  /** Who on the team makes them, for one who may not. */
  readonly projectMakers?: SignedInPerson['projectMakers'];
  /** Where they are signed in: this copy's host. */
  readonly place: string;
  /** The way out: done once the session is ended and the page leads on; a rejection is said by GanttApp. */
  readonly onSignOut: (how: PressHow) => Promise<void>;
  readonly switcher: SwitcherHere;
  /** Why the sign-in they came back from was refused, in the viewer's language as it stands; null when none was. */
  readonly refusal: () => string | null;
}

/** The workspace shown when the list could not be read: the one open, named by the copy's host. */
const HERE = 'here';

/**
 * A row as the design system lists it, in the switcher and in the list after signing in: each part only when known,
 * «Signed out» when its sign-in ran out.
 */
export function workspaceOf(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    name: row.name,
    logo: row.logo,
    email: row.email,
    ...(row.url === null ? {} : { url: row.url }),
    ...(row.role === null ? {} : { role: row.role }),
    ...(row.members === null ? {} : { members: row.members }),
    ...(row.lastIn === null ? {} : { lastIn: row.lastIn }),
    ...(row.person === null ? {} : { person: row.person }),
    ...(row.expired ? { expired: true } : {}),
  };
}

/**
 * The switcher's list, the current one, the company it is and, to its owner, whether it is the copy's last: the rows
 * read, the open one's name as the company; else the workspace here alone, and no company.
 */
function listed(signedIn: SignedInHere): Pick<GanttAppProps, 'workspaces' | 'workspace' | 'company' | 'workspaceLast'> {
  const { rows } = signedIn.switcher;
  if (rows === null || rows.length === 0) {
    const here = { id: HERE, name: signedIn.place, logo: null, email: signedIn.email, role: signedIn.role };
    return { workspaces: [here], workspace: HERE };
  }
  const open = rows.find((row) => row.current);
  const company = open === undefined ? {} : { company: { name: open.name, logo: open.logo, accent: null } };
  const last = open?.last === undefined ? {} : { workspaceLast: open.last };
  return { workspaces: rows.map(workspaceOf), workspace: open?.id ?? '', ...company, ...last };
}

/**
 * Who is entering, and the workspace switcher with every workspace the browser entered, the person's role in each.
 *
 * @remarks
 * The author is named only when the host knows them, so GanttApp asks otherwise. Their own row is how it offers what they
 * may do, on the team or off it. A refused sign-in they came back from is its one message over the plan. «Add» is given
 * only to whoever makes workspaces here.
 *
 * @knownIssue design - a person who is not the copy's owner is not told who installs updates and makes workspaces
 * (#472)
 */
export function whoProps(
  signedIn: SignedInHere | null,
): Pick<
  GanttAppProps,
  | 'author'
  | 'member'
  | 'account'
  | 'onSignOut'
  | 'workspaces'
  | 'workspace'
  | 'company'
  | 'workspaceLast'
  | 'switching'
  | 'onWorkspace'
  | 'onAddWorkspace'
  | 'onSignIn'
  | 'notice'
  | 'newProjects'
  | 'projectMakers'
> {
  if (signedIn === null) return {};
  const { opening, onSwitch, onAdd, onSignIn } = signedIn.switcher;
  const [why, makers] = [signedIn.refusal(), signedIn.projectMakers];
  return {
    ...(signedIn.member === null ? {} : { author: signedIn.member }),
    member: ownRow(signedIn),
    newProjects: signedIn.newProjects === true,
    ...(makers === undefined ? {} : { projectMakers: [...makers] }),
    account: { name: signedIn.name, email: signedIn.email, picture: signedIn.picture },
    onSignOut: signedIn.onSignOut,
    ...listed(signedIn),
    switching: opening(),
    onWorkspace: onSwitch,
    ...(onAdd === null ? {} : { onAddWorkspace: onAdd }),
    ...(onSignIn === null ? {} : { onSignIn }),
    ...(why === null ? {} : { notice: { id: 'signIn', text: why, kind: 'failed' } }),
  };
}
