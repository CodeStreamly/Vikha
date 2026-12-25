// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's agent key as a request brings it, compared in constant time with the SHA-256 kept.
 *
 * @remarks
 * The key is how the owner lets in an agent that cannot sign in with OAuth: whoever holds it works at `/mcp` in the
 * workspace that keeps the key, with its owner's access, whoever is signed in and whichever workspace is open on the
 * page, and no person is named on what it records. A client allowed on the
 * consent page works with the access of the person who allowed it instead (`agentReach.ts`). It is issued, replaced and
 * removed by `application/agentKey.ts`.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import type { AgentKeys } from '../application/agentKeyPorts.ts';

/** A key's SHA-256 in hex, the form the copy keeps it in. */
export function keyDigest(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/**
 * Whether the Authorization header carries the workspace's key.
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
