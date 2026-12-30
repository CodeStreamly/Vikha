// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace an AI client may be let into, as the server tells it alike on the consent window and in Settings →
 * Connections (`apps/gantt/server/src/interface/clientPlaces.ts`).
 */
import type { ClientSpace } from '../../../design-system/index.d.ts';
import type { ClientRights } from '../application/ports.ts';
import { everyOf, fieldOf, namedOf, oneOf, textOf } from './serverAnswer.ts';

/** The rights a client can have in a workspace. */
const RIGHTS = ['read', 'propose'] as const;

/** The status of a choice that does not hold any more: the workspaces changed since they were shown. */
export const CHANGED = 409;

/** The rights a value holds; null when it holds none. */
export function rightsOf(value: unknown): ClientRights | null {
  return oneOf(RIGHTS, fieldOf(value, 'rights'));
}

/** A workspace entered in this browser, as the design draws it; null when the value names none. */
function placeOf(value: unknown): ClientSpace | null {
  const named = namedOf(value);
  const [role, url] = [textOf(value, 'role'), textOf(value, 'url')];
  return (
    named && {
      ...named,
      ...{ logo: textOf(value, 'logo'), email: textOf(value, 'email'), person: textOf(value, 'person') },
      ...(role === null ? {} : { role }),
      ...(url === null ? {} : { url }),
      expired: fieldOf(value, 'expired') === true,
      ...(fieldOf(value, 'off') === 'role' ? { off: 'role' as const } : {}),
      rights: rightsOf(value),
    }
  );
}

/** The workspaces a value lists under the key; null when it lists none, or one the page cannot read. */
export function placesIn(value: unknown, key: string): ClientSpace[] | null {
  return everyOf(fieldOf(value, key), placeOf);
}
