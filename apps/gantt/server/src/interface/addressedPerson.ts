// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a request at a workspace's address comes from (#385): of the browser's sign-ins, the one whose person is in that
 * workspace, whichever workspace is open elsewhere.
 *
 * @remarks
 * The sign-ins that entered the workspace are asked first, then the others, so a person invited since needs no new
 * sign-in. When nobody is in it, the first live sign-in of somebody in another workspace is who asks, to be refused;
 * else, on the copy's own machine, the first of somebody in none, who is told what is their own there (#766), as at the
 * copy's own address, which leads on to a workspace. Every session renewed on the way is
 * kept (`passedOn.ts`), the refused one's too: dropped, its sign-in would be lost with the token it was renewed by.
 * A name typed is not asked where the workspace is entered by its owner's account alone (`nameWay.ts`): who is there by it
 * alone is nobody, and is asked to sign in.
 * What the route itself writes for a sign-in is written after it and wins, so one signed out stays out.
 *
 * @security every request at a workspace's address - who is in the workspace is checked now, for each sign-in asked
 */
import type { Session, SignedIn, Standing } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import type { Addressed } from '../application/workspacePorts.ts';
import type { Ctx, Whereabouts } from './answering.ts';
import { isLocalCopy } from './hosts.ts';
import { isNameWay } from './nameWay.ts';
import type { ServedWorkspaces } from './services.ts';
import { signInLine, signInsIn } from './signInCookies.ts';
import { passedOn } from './passedOn.ts';
import { keptSignIns, renewedWay, standingBy, type Doors } from './signIns.ts';

/** A live sign-in asked: who it names, its session renewed on the way, where they are. */
interface Met {
  readonly by: KeptSignIn;
  readonly person: SignedIn;
  readonly renewed: Session | null;
  readonly where: Whereabouts;
}

/** Whether the workspace was entered with this sign-in. */
function hasEntered({ entered }: KeptSignIn, { id }: Addressed): boolean {
  return entered.some((workspace) => workspace.id === id);
}

/** Where the person of a sign-in is, seen from this workspace. */
async function whereIs(
  { person, isIn }: Standing,
  at: Addressed,
  { switcher }: ServedWorkspaces,
): Promise<Whereabouts> {
  if (!isIn) return 'nowhere';
  return (await switcher.memberIn(at.id, person.email)) === null ? 'elsewhere' : 'here';
}

/** Whom this sign-in names at the workspace's address; null for nobody, or for a name where none is a way in. */
async function askedAt(
  c: Ctx,
  by: KeptSignIn,
  from: { doors: Doors; served: ServedWorkspaces },
): Promise<Standing | null> {
  if (by.way.kind === 'name' && !(await isNameWay(c, from.served))) return null;
  return standingBy(c, by, from.doors);
}

/** The browser's live sign-ins, those that entered the workspace first, up to the first whose person is in it. */
async function metAt(c: Ctx, at: Addressed, from: { doors: Doors; served: ServedWorkspaces }): Promise<Met[]> {
  const kept = keptSignIns(c);
  const entered = kept.filter((one) => hasEntered(one, at));
  const met: Met[] = [];
  for (const by of new Set([...entered, ...kept])) {
    const standing = await askedAt(c, by, from);
    if (standing === null) continue;
    const { person, renewed } = standing;
    const where = await whereIs(standing, at, from.served);
    met.push({ by, person, renewed, where });
    if (where === 'here') break;
  }
  return met;
}

/**
 * Who the request at the workspace's address comes from, kept for the request; null when no sign-in is live, or none
 * but of somebody in no workspace on a server.
 */
export async function personAt(
  c: Ctx,
  at: Addressed,
  from: { doors: Doors; served: ServedWorkspaces },
): Promise<Met | null> {
  const met = await metAt(c, at, from);
  const found = met.find(({ where }) => where === 'here') ?? met.find(({ where }) => where === 'elsewhere') ?? met[0];
  if (found === undefined || (found.where === 'nowhere' && !isLocalCopy(c))) return null;
  c.set('chosen', { by: found.by, asked: at.id, where: found.where });
  return found;
}

/** The sign-ins whose sessions were renewed while the one in the workspace was looked for, as they now are. */
export function renewedBefore(c: Ctx): KeptSignIn[] {
  return passedOn(c).flatMap((line) => signInsIn(line));
}

/** The workspace whose address the browser opened for the first time: none of its sign-ins entered it; null for none. */
export function firstOpened(c: Ctx): Addressed | null {
  const at = c.get('at');
  return at === undefined || keptSignIns(c).some((one) => hasEntered(one, at)) ? null : at;
}

/**
 * The line that lists the workspace under the sign-in its address was opened with, its session as renewed; none when
 * the browser lists it already, under this sign-in or another.
 */
export function listedHere(c: Ctx, renewed: Session | null): string[] {
  const [by, at] = [c.get('chosen')?.by, firstOpened(c)];
  if (by === undefined || at === null) return [];
  const entered = [...by.entered, { id: at.id, name: at.name }];
  return [signInLine({ ...by, way: renewedWay(by.way, renewed), entered }, at.id)];
}
