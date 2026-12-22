// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's agent key: issued once and shown once, kept as its SHA-256 only, compared in constant time.
 *
 * @remarks
 * The key is how the owner lets in an agent that cannot sign in with OAuth: whoever holds it works at `/mcp` in the
 * workspace that keeps the key, with its owner's access, whoever is signed in and whichever workspace is open on the
 * page, and no person is named on what it records. A client allowed on the
 * consent page works with the access of the person who allowed it instead (`agentReach.ts`).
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
