// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a sign-in begun now is proven by when its answer comes back, and what of it the provider is told. */
import type { Secrets } from './ports.ts';
import type { SignInAsked, SignInProof } from './signInPorts.ts';

/** The proof the browser keeps, and the same as the provider may see it: the verifier only as its challenge. */
interface Proving {
  readonly proof: SignInProof;
  readonly asked: SignInAsked;
}

/** The proof of a sign-in begun now, from new secrets, its state made of one of them. */
export function proving(secrets: Secrets, stateOf: (secret: string) => string): Proving {
  const [verifier, secret, nonce] = [secrets.secret(), secrets.secret(), secrets.secret()];
  const state = stateOf(secret);
  return { proof: { verifier, state, nonce }, asked: { challenge: secrets.challenge(verifier), state, nonce } };
}
