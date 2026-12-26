// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the copy's own address leads a page on the copy's own machine (#766): once the copy holds a workspace, to the
 * one opened last, so a person has their workspace's address alone to open.
 *
 * @remarks
 * The browser keeps the address of the workspace opened last in one cookie for every address, `vikha_last`, written as
 * somebody in the workspace opens it there. Whoever is signed in is led to that one while a person of the browser's is
 * in it, else to one of theirs; one signed out to that one, else to the workspace anybody came into last. What is open
 * at the copy's own address for its API stays as it was. A copy on a server, and one whose workspaces have no addresses,
 * lead nowhere and keep nothing.
 *
 * @security a request nobody signed in for - on the copy's own machine it learns one workspace's address, as it learns
 * the names the copy was entered by; and whose sign-ins the browser says it keeps only chooses where the page goes on
 * to, where who is there is asked again
 */
import type { SignInWay } from '../application/switcher.ts';
import type { Addressed } from '../application/workspacePorts.ts';
import { KEPT } from '../common/kept.ts';
import { nameEmail } from '../domain/enteredNames.ts';
import type { Ctx } from './answering.ts';
import { cookie, cookieOf } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import { urlField } from './places.ts';
import type { Found } from './requestPerson.ts';
import type { ServedWorkspaces } from './services.ts';
import { keptSignIns } from './signIns.ts';
import { reachOf } from './wideCookies.ts';

/** The cookie that names the workspace opened last, by its address. */
const LAST = 'vikha_last';

/** The line that keeps the workspace at this address as the one opened last; none where it is kept, or never is. */
export function lastKept(c: Ctx): string[] {
  const [at, place] = [c.get('at'), c.get('place') ?? null];
  if (at === undefined || place === null || !isLocalCopy(c) || cookieOf(c, LAST) === at.address) return [];
  return [cookie(LAST, at.address, { path: '/', seconds: KEPT }) + reachOf(place.base)];
}

/** Whose the browser says a sign-in is: the account's address, or the one the name is known by. */
function emailOf(way: SignInWay): string {
  return way.kind === 'account' ? way.email : nameEmail(way.name);
}

/** The workspace this browser opened last, where the copy still holds it. */
async function lastHere(c: Ctx, served: ServedWorkspaces): Promise<Addressed | null> {
  const address = cookieOf(c, LAST);
  return address === undefined ? null : served.at(address);
}

/** Whether a person of the browser's sign-ins is in this workspace. */
async function isTheirs(c: Ctx, { switcher }: ServedWorkspaces, { id }: Addressed): Promise<boolean> {
  const emails = new Set(keptSignIns(c).map(({ way }) => emailOf(way)));
  const places = await Promise.all([...emails].map((email) => switcher.memberIn(id, email)));
  return places.some((place) => place !== null);
}

/** The person's own workspace: the one they ask for, else their first. */
async function ownOf({ switcher }: ServedWorkspaces, { person, asked }: Found): Promise<Addressed | null> {
  const open = asked === null ? null : await switcher.memberIn(asked, person.email);
  return open ?? (await switcher.memberships(person.email))[0] ?? null;
}

/** The workspace a page at the copy's own address goes on to, for this person or for nobody; null when there is none. */
async function onward(c: Ctx, served: ServedWorkspaces, found: Found | null): Promise<Addressed | null> {
  const last = await lastHere(c, served);
  if (found === null) return last ?? served.enteredLast();
  return last !== null && (await isTheirs(c, served, last)) ? last : ownOf(served, found);
}

/** Where a page at the copy's own address goes on to, as a field of the session's answer: none where it stays. */
export async function leadField(
  c: Ctx,
  served: ServedWorkspaces,
  found: Found | null,
): Promise<{ readonly lead?: string }> {
  if (c.get('at') !== undefined || !isLocalCopy(c)) return {};
  const { url } = urlField(c, (await onward(c, served, found))?.address ?? null);
  return url === undefined ? {} : { lead: url };
}
