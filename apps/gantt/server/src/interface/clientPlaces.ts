// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A set of workspaces for an AI client over HTTP, alike on the consent window and in Settings → Connections.
 *
 * @remarks
 * A row: `{"id", "name", "logo", "email", "person", "role", "expired", "rights"}`, the first seven as the switcher's
 * list has them (`switcher.ts`), `rights` what the client may do there now for that person (null: it is not in), and
 * `"off": "role"` where the person's role lets no client in, and its address as `"url"` where the switcher tells it. A choice: `[{"id", "rights"}]`, no workspace twice. A choice
 * that does not hold by the time it is made is answered 409 `{"error", "kind": "changed"}` with the rows as they are.
 */
import { z } from 'zod';
import type { PlaceRights } from '../application/accessPorts.ts';
import { offFor, type Offer } from '../application/knownWorkspaces.ts';
import type { Ctx } from './answering.ts';
import { urlField } from './places.ts';

/** The most workspaces a choice names. */
const MOST = 100;

/** What the person is told when their choice does not hold any more. */
export const CHANGED = {
  error: 'The workspaces changed since they were shown: look at them and choose again',
  kind: 'changed',
} as const;

/** A set of workspaces with the rights in each, no workspace twice. */
export const CHOICE = z
  .array(z.object({ id: z.string().min(1).max(100), rights: z.enum(['read', 'propose']) }).strict())
  .max(MOST)
  .refine((places) => new Set(places.map(({ id }) => id)).size === places.length, 'A workspace is named twice');

/** The choice in the use cases' words. */
export function placesIn(choice: z.infer<typeof CHOICE>): readonly PlaceRights[] {
  return choice.map(({ id, rights }) => ({ workspace: id, rights }));
}

/** The row of a workspace as the page gets it. */
function shownPlace(c: Ctx, offer: Offer): Record<string, unknown> {
  const { id, name, address, logo, email, person, role } = offer.row;
  const off = offFor(offer);
  return {
    id,
    name,
    logo,
    email,
    person,
    role,
    expired: offer.row.expired,
    ...(off === null ? {} : { off }),
    rights: offer.rights,
    ...urlField(c, address),
  };
}

/** The rows of these workspaces as the page gets them. */
export function shownPlaces(c: Ctx, offers: readonly Offer[]): readonly Record<string, unknown>[] {
  return offers.map((offer) => shownPlace(c, offer));
}
