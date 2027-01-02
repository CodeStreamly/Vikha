// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The name of the agent that made a change, put on everything the change keeps. */
import type { TasksWritten } from './ownTasks.ts';

/**
 * What a change keeps, each line of a history and each link made or taken away signed by the agent that did it, if one
 * did.
 */
export function signedBy(written: TasksWritten, agent: string | undefined): TasksWritten {
  if (agent === undefined) return written;
  const { links } = written;
  const signed = <Said>(said: Said): Said & { readonly agent: string } => ({ ...said, agent });
  return {
    ...written,
    lines: written.lines.map((line) => ({ ...line, change: signed(line.change) })),
    ...(links && { links: { ...links, made: links.made.map(signed), removed: links.removed.map(signed) } }),
  };
}
