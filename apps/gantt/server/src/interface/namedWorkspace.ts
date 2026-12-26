// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace a command run by hand names: by the first part of its address alone, `acme`, as the workspace keeps it
 * (`domain/workspaceAddress.ts`).
 */
import type { Services, ServedWorkspaces } from './services.ts';

/** How a workspace is named to a command. */
export const NAMED = "by the first part of its address, acme for acme.<the copy's address>";

/** What a command finds: the workspace it is for, or why there is none. */
export type Found = { readonly services: Services } | { readonly why: string };

/** The workspace at the address. */
export async function namedAt(served: ServedWorkspaces, address: string): Promise<Found> {
  const at = await served.at(address);
  const services = at === null ? null : await served.of(at.id);
  return services === null ? { why: `No workspace of this copy is at ${address}: name it ${NAMED}` } : { services };
}
