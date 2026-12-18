// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A call that keeps each name it is given and answers this (null: it succeeds; an Error: it rejects with it). */
export function fakeNamedCall(failure: Error | null = null): {
  readonly names: string[];
  readonly call: (name: string) => Promise<void>;
} {
  const names: string[] = [];
  return {
    names,
    call: (name) => {
      names.push(name);
      return failure === null ? Promise.resolve() : Promise.reject(failure);
    },
  };
}
