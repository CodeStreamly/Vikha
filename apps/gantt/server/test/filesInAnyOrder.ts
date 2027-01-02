// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Files of a system that lists a folder in no order that can be relied on: here from the last name to the first. */
import type * as Files from 'node:fs';

/** The module this reads as it is, but the names in a folder come the other way round. */
export async function inAnyOrder(original: () => Promise<typeof Files>): Promise<unknown> {
  const files = await original();
  return { ...files, readdirSync: (folder: string) => files.readdirSync(folder).toReversed() };
}
