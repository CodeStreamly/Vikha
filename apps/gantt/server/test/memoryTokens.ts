// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tokens of AI clients in memory (`memoryAccess.ts`): which refresh token each came from, and whether it works still. */
import { RENEWED_AGAIN_SECONDS, type IssuedToken } from '../src/domain/access.ts';

/** A token in memory: as issued, its grants, the refresh token it came from, when it was first used, whether it is over. */
interface MemoryToken extends IssuedToken {
  readonly from: string | null;
  grants: readonly string[];
  usedAt: number | null;
  isRevoked: boolean;
}

/** The tokens by their digests. */
export class MemoryTokens extends Map<string, MemoryToken> {
  /** Keep the tokens for these grants, turned over from that one if any. */
  keep(tokens: readonly IssuedToken[], grants: readonly string[], from: string | null): void {
    for (const token of tokens) this.set(token.digest, { ...token, grants, from, usedAt: null, isRevoked: false });
  }

  /** The access token called at this moment; one that is not kept is nobody's. */
  arrive(access: string, at: number): void {
    const called = this.get(access);
    if (called !== undefined) called.usedAt = at;
  }

  /** Whether the token works at this moment: not over, and turned over never, only just, or into none that was used. */
  isWorking({ digest, kind, usedAt, isRevoked }: MemoryToken, at: number): boolean {
    if (isRevoked || usedAt === null || kind === 'access') return !isRevoked;
    return usedAt > at - RENEWED_AGAIN_SECONDS || this.#into(digest).every((next) => next.usedAt === null);
  }

  /** The refresh token turned over: again after the seconds, what it was turned into is over and they start anew. */
  turn(token: MemoryToken, at: number): void {
    if (token.usedAt !== null && token.usedAt > at - RENEWED_AGAIN_SECONDS) return;
    for (const next of this.#into(token.digest)) next.isRevoked = true;
    token.usedAt = at;
  }

  /** The tokens this refresh token was turned into. */
  #into(refresh: string): MemoryToken[] {
    return [...this.values()].filter(({ from }) => from === refresh);
  }
}
