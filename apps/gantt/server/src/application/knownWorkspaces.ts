// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces a browser knows, as an AI client may be let into them: who would let it in there, what it may do there
 * now, and whether a choice of them holds.
 *
 * @remarks
 * The rows are the switcher's. A workspace is given only through a live sign-in of the browser whose person is an
 * active member there; one whose sign-in ran out is known by what the browser kept of it, which gives nothing: it only
 * finds what the client has there already, so the person can take it back. What a client had it keeps, at no more than
 * its rights, in a workspace where it would not be let in anew.
 *
 * @security every workspace an AI client is let into - a live sign-in's person there lets it in, never one whose role
 * there is `client`
 */
import type { AgentRights, CodePlace, Grant, GrantPerson } from '../domain/access.ts';
import { isClientRole } from '../domain/rights.ts';
import { nameEmail } from '../domain/enteredNames.ts';
import type { PlaceRights } from './accessPorts.ts';
import type { HeldSignIn, SwitcherRow, WorkspaceSwitcher } from './switcher.ts';

/** What a choice shows of a workspace: the switcher's own row, less what only the switcher needs. */
type KnownRow = Pick<SwitcherRow, 'id' | 'name' | 'address' | 'logo' | 'email' | 'person' | 'role' | 'expired'>;

/** A workspace the browser knows, and the person who acts there; null on a copy without sign-in. */
export interface KnownWorkspace {
  readonly row: KnownRow;
  readonly by: GrantPerson | null;
}

/** A known workspace with what the client may do there now for that person; null: it is not in. */
export interface Offer extends KnownWorkspace {
  readonly rights: AgentRights | null;
}

/** The person of a sign-in that ran out, as a grant of theirs names them. */
function keptPerson({ email, person }: KnownRow): GrantPerson {
  const name = person ?? '';
  return { email: email?.toLowerCase() ?? nameEmail(name), name };
}

/** The workspaces these sign-ins of a browser list, in the switcher's order, each with who acts there. */
export async function knownWorkspaces(
  switcher: Pick<WorkspaceSwitcher, 'rows' | 'enteredBy'>,
  held: readonly HeldSignIn[],
): Promise<readonly KnownWorkspace[]> {
  const rows = await switcher.rows(held, null);
  const known = await Promise.all(
    rows.map(async (row) => {
      if (row.expired) return { row, by: keptPerson(row) };
      const found = await switcher.enteredBy(held, row.id);
      if (found === null) return null;
      const { person, workspace } = found;
      return { row: { ...row, role: workspace.role }, by: { email: person.email.toLowerCase(), name: person.name } };
    }),
  );
  return known.filter((one) => one !== null);
}

/** The last of these grants the person who acts in the workspace gave there. */
export function grantIn<G extends Grant>({ row, by }: KnownWorkspace, grants: readonly G[]): G | undefined {
  return grants.findLast(({ workspace, person }) => workspace === row.id && person?.email === by?.email);
}

/** Each known workspace with what these grants, the first started first, let the client do for the person there. */
export function offersOf(known: readonly KnownWorkspace[], grants: readonly Grant[]): readonly Offer[] {
  return known.map((one) => ({ ...one, rights: grantIn(one, grants)?.rights ?? null }));
}

/**
 * The same over every grant of a client that signs in, whoever gave them.
 *
 * @remarks
 * Whose a sign-in that ran out was is only the browser's word, so its workspace is told by the connections that a live
 * sign-in's person gave alone.
 */
export function standingOffers(known: readonly KnownWorkspace[], grants: readonly Grant[]): readonly Offer[] {
  const live = known.filter(({ row }) => !row.expired);
  const theirs = new Set(live.map((one) => grantIn(one, grants)?.connection));
  const proven = grants.filter(({ connection }) => theirs.has(connection));
  return known.flatMap((one) => offersOf([one], one.row.expired ? proven : grants));
}

/** Why no client is let into this workspace by the person there: their role; null when they may let it in. */
export function offFor({ row }: KnownWorkspace): 'role' | null {
  return row.role !== null && isClientRole(row.role) ? 'role' : null;
}

/** Whether the person may let a client into this workspace, or give it more there. */
function canGive(known: KnownWorkspace | undefined): boolean {
  return known !== undefined && !known.row.expired && offFor(known) === null;
}

/** Whether these rights are more than the client had; null: it was not in. */
export function isMore(rights: AgentRights, had: AgentRights | null): boolean {
  return had === null || (rights === 'propose' && had === 'read');
}

/** Whether the client may be let into this workspace with these rights, or stay in it with no more than it has. */
function isTaken(offer: Offer | undefined, rights: AgentRights): boolean {
  return canGive(offer) || (offer?.row.expired === false && !isMore(rights, offer.rights));
}

/** The known workspace with this id. */
function withId<K extends KnownWorkspace>(known: readonly K[], id: string): K | undefined {
  return known.find(({ row }) => row.id === id);
}

/**
 * What a consent to these workspaces keeps: each one chosen, and each one the client is in and was not chosen for, which
 * it leaves; null when one of them may not be given by now.
 */
export function chosenPlaces(offers: readonly Offer[], chosen: readonly PlaceRights[]): readonly CodePlace[] | null {
  if (!chosen.every(({ workspace, rights }) => isTaken(withId(offers, workspace), rights))) return null;
  const given = new Map(chosen.map(({ workspace, rights }) => [workspace, rights]));
  return offers.flatMap(({ row, by, rights: had }) => {
    const rights = given.get(row.id) ?? null;
    return rights === null && had === null ? [] : [{ workspace: row.id, rights, person: by }];
  });
}

/**
 * Whether a connected client may be moved from where it stood to these workspaces: each one added, and each one given
 * more rights, may be given by now; fewer rights and an end always may.
 */
export function isMoveGiven(
  known: readonly KnownWorkspace[],
  { was, to }: { readonly was: readonly PlaceRights[]; readonly to: readonly PlaceRights[] },
): boolean {
  const had = new Map(was.map(({ workspace, rights }) => [workspace, rights]));
  return to.every(
    ({ workspace, rights }) => !isMore(rights, had.get(workspace) ?? null) || canGive(withId(known, workspace)),
  );
}
