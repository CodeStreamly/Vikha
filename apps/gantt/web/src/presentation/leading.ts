// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The browser led from the copy's own address to a workspace's (`application/ownAddress.ts`), on the page asked for. */
import { ledTo, pageThere, type PageAt } from '../application/ownAddress.ts';
import { refusedAt, type SignInRefusal } from '../application/signInPage.ts';
import type { WorkspaceRow } from '../application/workspaces.ts';

/** The part of the window that is led: where it is, and the ways on. */
export interface LeadHost {
  readonly location: PageAt & { assign(url: string): void; replace(url: string): void };
}

/**
 * Whether the page went on to this workspace's own address, with the reason the sign-in that ended here was refused.
 *
 * @remarks
 * The page left takes no place in the browser's history: «Back» there would only lead on again.
 */
export function isLed(
  { location }: LeadHost,
  workspace: WorkspaceRow | undefined,
  refusal: SignInRefusal | null = null,
): boolean {
  const url = ledTo(workspace, location);
  if (url !== null) location.replace(refusal === null ? url : refusedAt(url, refusal));
  return url !== null;
}

/** The ways on of a page: where the person chose to go, and where the page leads by itself, out of the browser's history. */
interface WaysOn {
  readonly go: (url: string) => void;
  readonly lead: (url: string) => void;
}

/** The ways on of this window's page. */
export function waysOn({ location }: { readonly location: Pick<LeadHost['location'], 'assign' | 'replace'> }): WaysOn {
  return {
    go: (url) => {
      location.assign(url);
    },
    lead: (url) => {
      location.replace(url);
    },
  };
}

/** Goes to a workspace picked in place of the page asked for: to that page there, else to the copy's start. */
export function landingAt({ location }: LeadHost): (url: string) => void {
  return (url) => {
    location.assign(pageThere(url, location));
  };
}
