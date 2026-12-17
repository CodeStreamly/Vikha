// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's agent key: issued once and shown once, kept as its SHA-256 only, compared in constant time.
 *
 * @remarks
 * Until people sign in, the key is how the copy's owner lets an agent in at `/mcp`: whoever holds it works as the
 * agent, with the rights the page has on this copy.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AgentKeys } from '../application/ports.ts';

/** A key's SHA-256 in hex, the form the copy keeps it in. */
export function keyDigest(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/**
 * Whether the Authorization header carries the copy's key.
 *
 * @remarks
 * Only `Bearer <key>` whose SHA-256 is the kept one passes; nothing passes before a key was issued.
 */
export async function hasAgentKey(header: string | undefined, keys: AgentKeys): Promise<boolean> {
  const kept = await keys.digest();
  const given = /^Bearer (\S+)$/u.exec(String(header))?.[1];
  if (kept === null || given === undefined) return false;
  return timingSafeEqual(Buffer.from(keyDigest(given), 'hex'), Buffer.from(kept, 'hex'));
}

/** Issue a new key, keep its SHA-256 in place of the last (which stops working), and give the key, to show once. */
export async function issueAgentKey(keys: AgentKeys): Promise<string> {
  const key = randomBytes(32).toString('base64url');
  await keys.keep(keyDigest(key));
  return key;
}
