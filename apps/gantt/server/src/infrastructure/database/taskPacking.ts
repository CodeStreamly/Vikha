// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of a tracker packed and unpacked by gzip, a few at a time.
 *
 * @remarks
 * Each one packed at once holds a stream of its own, some 170 KB of memory (Node 26: zlib, memory usage), so a pull of
 * thousands of tasks may not open one for each.
 */
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import type { CopiedTask } from '../../application/ports.ts';
import { eachOf } from '../../common/eachOf.ts';

/** The most tasks packed or unpacked at once. */
const AT_ONCE = 4;

/** How a task's text is made smaller, and brought back. */
export interface Packing {
  readonly pack: (text: string) => Promise<Buffer>;
  readonly unpack: (body: Buffer) => Promise<string>;
}

/** A packed task and its key. */
export interface PackedTask {
  readonly key: string;
  readonly body: Buffer;
}

const zipped = promisify(gzip);
const unzipped = promisify(gunzip);

/** By gzip. */
export const GZIP: Packing = {
  pack: (text) => zipped(text),
  unpack: async (body) => (await unzipped(body)).toString(),
};

/** What is made of each, a few at a time, in the order they are ready. */
async function each<From, To>(all: readonly From[], make: (one: From) => Promise<To>): Promise<To[]> {
  const made: To[] = [];
  await eachOf(all, AT_ONCE, async (one) => {
    made.push(await make(one));
  });
  return made;
}

/** The tasks with these keys packed, the text of each asked for when its turn comes. */
export function packedOf(
  { pack }: Packing,
  keys: readonly string[],
  bodyOf: (key: string) => string,
): Promise<PackedTask[]> {
  return each(keys, async (key) => ({ key, body: await pack(bodyOf(key)) }));
}

/** The packed tasks as they were. */
export function unpackedOf({ unpack }: Packing, tasks: readonly PackedTask[]): Promise<CopiedTask[]> {
  return each(tasks, async ({ key, body }) => ({ key, body: await unpack(body) }));
}
