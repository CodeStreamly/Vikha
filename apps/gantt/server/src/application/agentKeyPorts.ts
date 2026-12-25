// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where each workspace's agent key is kept. */
import type { AgentKeyRefusalKind } from '@vikha/domain';
import type { WorkspaceEntry } from './workspacePorts.ts';

/** What a change of the key leaves in the workspace's history: who made it, why, and what it changed. */
export type HistoryLine = Omit<WorkspaceEntry, 'gone'>;

/** The key kept, as it may be told: who set it (null: from before it was recorded) and when, ISO 8601 in UTC. */
export interface KeptAgentKey {
  readonly by: string | null;
  readonly at: string;
  /** What names this key and no other, made from neither the key nor its digest. */
  readonly mark: string;
}

/** Why a write changed nothing: the workspace is deleted, or its key is not the one the write was done over. */
export type KeyUnchanged = Exclude<AgentKeyRefusalKind, 'notOwner'>;

/** Who sets a key, a person by their name or a command by its own, and the line it leaves in the workspace's history. */
export interface KeySet {
  readonly by: string;
  readonly line: HistoryLine;
}

/**
 * A workspace's agent key, kept as its SHA-256 only, so the key itself is never stored.
 *
 * @invariant A change and its line in the history are kept together or not at all; of two changes at once over the same
 * key, or over none, one is kept.
 */
export interface AgentKeys {
  /** The kept key's SHA-256 in hex; null while there is none. */
  digest(): Promise<string | null>;
  /** Who set the key kept, when, and its mark; null while there is none. */
  kept(): Promise<KeptAgentKey | null>;
  /** Keep the first key's, answered as it is kept; nothing when one is kept already. */
  add(digest: string, set: KeySet): Promise<KeptAgentKey | KeyUnchanged>;
  /** Keep the next key's in place of the one with this mark, which stops working; nothing when that is not the one kept. */
  replace(digest: string, set: KeySet, seen: string): Promise<KeptAgentKey | KeyUnchanged>;
  /** Keep the key with this mark no more, null once it is gone; nothing when that is not the one kept. */
  drop(line: HistoryLine, seen: string): Promise<KeyUnchanged | null>;
}
