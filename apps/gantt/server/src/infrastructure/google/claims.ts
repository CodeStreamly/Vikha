// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What Google signs about the person who came back, in Vikha's words, and whether its word on their address is enough. */
import { z } from 'zod';
import type { SessionPerson } from '../../application/ports.ts';

/** What Google signs about the person. */
export const CLAIMS = z.object({
  sub: z.string().min(1),
  email: z.string().min(1).toLowerCase(),
  email_verified: z.boolean().default(false),
  name: z.string().optional(),
  picture: z.string().optional(),
  hd: z.string().optional(),
});

/** What Google signed about the person, once read. */
export type Claims = z.infer<typeof CLAIMS>;

/** The name Google signs for the person; their address when it signs none, or spaces alone. */
function nameIn({ name, email }: Claims): string {
  return name === undefined || name.trim() === '' ? email : name;
}

/** The person in Vikha's words. */
export function personOf(claims: Claims): SessionPerson {
  return {
    id: claims.sub,
    email: claims.email,
    name: nameIn(claims),
    picture: claims.picture ?? null,
    domain: claims.hd ?? null,
  };
}

/**
 * Whether Google answers for a verified address: a Gmail one, or one of a Google Workspace (`hd`).
 *
 * @remarks
 * At any other address Google checked it once, when the account was made, and it may have changed hands since
 * (Google's «Verify the Google ID token on your server side», read 2026-12-22).
 */
export function isAnsweredFor(claims: Claims): boolean {
  return claims.hd !== undefined || claims.email.endsWith('@gmail.com');
}
