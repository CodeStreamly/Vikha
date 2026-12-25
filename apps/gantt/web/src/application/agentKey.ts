// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent key of the open workspace, in its owner's hands (#417): whether one is kept, and the acts on it.
 *
 * @remarks
 * The page never keeps the key: it is in the answer to the act that made it, once.
 */
import type { AgentKeyMade, AgentKeyRefusalKind, AgentKeyState } from '@vikha/domain';
import type { PageSession } from './session.ts';
import type { WorkspaceRow } from './workspaces.ts';

/** The server refused an act on the key, and why; nothing was changed. */
export class AgentKeyRefusedError extends Error {
  override readonly name = 'AgentKeyRefusedError';
  readonly kind: AgentKeyRefusalKind;

  /** Refused for this reason, in the server's words. */
  constructor(kind: AgentKeyRefusalKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

/**
 * The server's agent keys, each of the workspace with this id.
 *
 * @remarks
 * Each act carries the mark of the key the person saw, null when they saw none: the server does nothing when another is
 * kept by then. Every call rejects with an {@link AgentKeyRefusedError} when the server refuses it, with an Error
 * otherwise: then whether the act was done is not known.
 */
export interface AgentKeySource {
  /** Whether a key is kept, who set it, its mark and where agents connect. */
  read(workspace: string): Promise<AgentKeyState>;
  /** The first key. */
  issue(workspace: string, seen: string | null): Promise<AgentKeyMade>;
  /** The next key; the one kept stops working. */
  replace(workspace: string, seen: string | null): Promise<AgentKeyMade>;
  /** No key any more. */
  remove(workspace: string, seen: string | null): Promise<AgentKeyState>;
}

/**
 * The workspace whose key this page is for: the one open, when the person owns it; null for anybody else.
 *
 * @remarks
 * A browser from before it kept which workspace is open names none; the only one it is in is then the one open.
 */
export function ownedWorkspace(session: PageSession, rows: readonly WorkspaceRow[] | null): string | null {
  if (session.person?.role !== 'owner' || rows === null) return null;
  const only = rows.length === 1 ? rows[0] : undefined;
  return (rows.find((row) => row.current) ?? only)?.id ?? null;
}
