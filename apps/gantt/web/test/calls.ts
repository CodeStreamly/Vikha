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

/** What reading each answer came to: `read` when it resolved, else its rejection's message. */
export function outcomesOf<T>(answers: readonly T[], read: (answer: T) => Promise<unknown>): Promise<string[]> {
  return Promise.all(
    answers.map((answer) =>
      read(answer).then(
        () => 'read',
        (error: unknown) => (error instanceof Error ? error.message : 'odd'),
      ),
    ),
  );
}
