// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a request at a workspace's address comes from (#385): of the browser's sign-ins, the one whose person is in that
 * workspace, whichever workspace is open elsewhere.
 *
 * @remarks
 * The sign-ins that entered the workspace are asked first, then the others, so a person invited since needs no new
 * sign-in. When nobody is in it, the first live sign-in is who asks, to be refused. Every session renewed on the way is
 * kept (`wideCookies.ts`), the refused one's too: dropped, its sign-in would be lost with the token it was renewed by.
 * What the route itself writes for a sign-in is written after it and wins, so one signed out stays out.
 *
 * @security every request at a workspace's address - who is in the workspace is checked now, for each sign-in asked
 */
import type { Session, SignedIn } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import type { Addressed } from '../application/workspacePorts.ts';
import type { Ctx } from './answering.ts';
import type { ServedWorkspaces } from './services.ts';
import { signInLine, signInsIn } from './signInCookies.ts';
import { cookieOf } from './cookies.ts';
import { keptSignIns, OPEN, personBy, renewedLines, renewedWay, type Doors } from './signIns.ts';

/** A live sign-in asked: who it names, its session renewed on the way, whether they are in the workspace. */
interface Met {
  readonly by: KeptSignIn;
  readonly person: SignedIn;
  readonly renewed: Session | null;
  readonly isIn: boolean;
}

/** Whether the workspace was entered with this sign-in. */
function hasEntered({ entered }: KeptSignIn, { id }: Addressed): boolean {
  return entered.some((workspace) => workspace.id === id);
}

/** The browser's live sign-ins, those that entered the workspace first, up to the first whose person is in it. */
async function metAt(c: Ctx, at: Addressed, from: { doors: Doors; served: ServedWorkspaces }): Promise<Met[]> {
  const kept = keptSignIns(c);
  const entered = kept.filter((one) => hasEntered(one, at));
  const met: Met[] = [];
  for (const by of new Set([...entered, ...kept])) {
    const known = await personBy(c, by.way, from.doors);
    if (known === null) continue;
    const isIn = (await from.served.switcher.memberIn(at.id, known.person.email)) !== null;
    met.push({ by, ...known, isIn });
    if (isIn) break;
  }
  return met;
}

/** Who the request at the workspace's address comes from, kept for the request; null when no sign-in is live. */
export async function personAt(
  c: Ctx,
  at: Addressed,
  from: { doors: Doors; served: ServedWorkspaces },
): Promise<Met | null> {
  const met = await metAt(c, at, from);
  const found = met.find((one) => one.isIn) ?? met[0];
  if (found === undefined) return null;
  c.set(
    'passed',
    met.flatMap(({ by, renewed }) => (renewed === null ? [] : renewedLines(by, renewed))),
  );
  c.set('chosen', { by: found.by, asked: at.id, isIn: found.isIn });
  return found;
}

/** The sign-ins whose sessions were renewed while the one in the workspace was looked for, as they now are. */
export function renewedBefore(c: Ctx): KeptSignIn[] {
  const passed = c.get('passed');
  return passed === undefined ? [] : passed.flatMap((line) => signInsIn(line));
}

/** The lines the session's answer sets: the session renewed on the way kept, and the workspace listed as entered. */
export function openedLines(c: Ctx, found: Pick<Met, 'renewed'> & { readonly by: KeptSignIn | null }): string[] {
  const { by, renewed } = found;
  return [...(renewed === null ? [] : renewedLines(by, renewed, cookieOf(c, OPEN))), ...listedHere(c, renewed)];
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
function listedHere(c: Ctx, renewed: Session | null): string[] {
  const [by, at] = [c.get('chosen')?.by, firstOpened(c)];
  if (by === undefined || at === null) return [];
  const entered = [...by.entered, { id: at.id, name: at.name }];
  return [signInLine({ ...by, way: renewedWay(by.way, renewed), entered }, at.id)];
}
