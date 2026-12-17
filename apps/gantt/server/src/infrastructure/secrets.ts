// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Secrets from Node's cryptographic random source, digests by SHA-256, and now from the system clock.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Moment, Secrets } from '../application/ports.ts';

/** Random ids and secrets, and their SHA-256 digests. */
export class NodeSecrets implements Secrets {
  /** A random UUID. */
  id(): string {
    return randomUUID();
  }

  /** 32 random bytes, base64url. */
  secret(): string {
    return randomBytes(32).toString('base64url');
  }

  /** The SHA-256 of the text, hex. */
  digest(text: string): string {
    return createHash('sha256').update(text).digest('hex');
  }

  /** The base64url of the verifier's SHA-256 (RFC 7636 §4.2, S256). */
  challenge(verifier: string): string {
    return createHash('sha256').update(verifier).digest('base64url');
  }
}

/** Now, by the system clock. */
export class SystemMoment implements Moment {
  /** Whole seconds since the epoch. */
  seconds(): number {
    return Math.floor(Date.now() / 1000);
  }
}
