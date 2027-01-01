// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces the consent window offers an AI client, and the client let into the ones the person chose, each by the
 * sign-in of the browser that belongs there.
 *
 * @remarks
 * At a workspace's own address that one alone is offered and taken. The rows are read anew when the person answers, so
 * a sign-in that ran out, a person who left or a role that lets no client in since then is answered `changed`, with
 * nothing kept. A workspace the client is in and the person did not choose is one it leaves with the exchange of the
 * code, one whose sign-in ran out too, as its row says beforehand. One that is not among the rows it goes on in: by its
 * new tokens where a person the code lets it in for gave it, else by those it has (`domain/replacing.ts`).
 *
 * @security the workspaces an AI client is let into - each through a live sign-in whose person is an active member there
 */
import type { AgentAccess, Asked } from '../application/access.ts';
import type { PlaceRights } from '../application/accessPorts.ts';
import { chosenPlaces, standingOffers, type KnownWorkspace, type Offer } from '../application/knownWorkspaces.ts';
import type { AgentClient } from '../domain/access.ts';
import { json, type Ctx } from './answering.ts';
import { CHANGED, shownPlaces } from './clientPlaces.ts';
import { knownIn } from './heldSignIns.ts';
import type { ServedWorkspaces } from './services.ts';

/** The first workspace of a copy without sign-in, which names nobody and is all its owner's. */
function ownersFirst(served: ServedWorkspaces): readonly KnownWorkspace[] {
  const held = served.first().workspace.held();
  if (held === null) return [];
  const row = {
    id: held.id,
    name: held.name,
    address: held.address,
    logo: null,
    email: null,
    person: null,
    expired: false,
  };
  return [{ row: { ...row, role: 'owner' }, by: null }];
}

/** The workspaces offered to the client, with what it may do in each now. */
export async function offeredTo(c: Ctx, served: ServedWorkspaces, client: AgentClient): Promise<readonly Offer[]> {
  const known = c.get('signedIn') === undefined ? ownersFirst(served) : await knownIn(c, served);
  const at = c.get('at');
  const access: AgentAccess = served.first().access;
  const offers = standingOffers(known, await access.standing(client.id));
  return offers.filter(({ row }) => at === undefined || row.id === at.id);
}

/** The answer to a choice that does not hold any more: the workspaces as they are. */
function changedSince(c: Ctx, offers: readonly Offer[]): Response {
  return json(c, 409, { ...CHANGED, workspaces: shownPlaces(c, offers), redirect: null });
}

/** The client let into every workspace chosen, or into none: where the person goes. */
export async function letInto(
  c: Ctx,
  served: ServedWorkspaces,
  [asked, chosen]: [Asked, readonly PlaceRights[]],
): Promise<Response> {
  const offers = await offeredTo(c, served, asked.client);
  const places = chosenPlaces(offers, chosen);
  if (places === null) return changedSince(c, offers);
  return json(c, 200, { redirect: await served.first().access.allow(asked, places) });
}
