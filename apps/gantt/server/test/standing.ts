// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What stands in the process a test file runs in, and what of it the file changed.
 *
 * @remarks
 * Only names are told, never values: the environment may hold a password. Not watched: what a file changes inside an
 * object that stays in its place, such as a built-in's prototype.
 */
import { vi } from 'vitest';

/** What a global's name holds: what it gives, or what gives it. */
interface Held {
  readonly get?: unknown;
  readonly value?: unknown;
}

/** What every global name stands for, a getter by itself and not by what it gives: Node fills some as they are first read. */
function globals(): (readonly [string, unknown])[] {
  return Reflect.ownKeys(globalThis).map((name) => {
    const own: Held | undefined = Reflect.getOwnPropertyDescriptor(globalThis, name);
    return [`the global ${String(name)}`, own?.get ?? own?.value] as const;
  });
}

/** What stands in the process now, each thing under the name it is told by. */
export function standing(): ReadonlyMap<string, unknown> {
  return new Map<string, unknown>([
    ['the clock', vi.getMockedSystemTime() === null],
    ['the working folder', process.cwd()],
    ['the exit code', process.exitCode],
    ...globals(),
    ...Object.entries(process.env).map(([name, value]) => [`the variable ${name}`, value] as const),
    ...process.eventNames().map((name) => [`who listens to ${String(name)}`, process.listenerCount(name)] as const),
  ]);
}

/** A global that is a library's own, kept from its first reading on: under a symbol, or a name that opens with `__`. */
const LIBRARYS = /^the global (?:Symbol\(|__)/u;

/** The names of all that stands otherwise than it was found, but for what a library added as it was first read. */
export function changedSince(found: ReadonlyMap<string, unknown>): string[] {
  const left = standing();
  const names = new Set([...found.keys(), ...left.keys()]);
  const changed = [...names].filter((name) => !Object.is(found.get(name), left.get(name)));
  return changed.filter((name) => found.has(name) || !LIBRARYS.test(name));
}
