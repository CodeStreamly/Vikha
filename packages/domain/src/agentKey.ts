// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace's agent key, as the server answers it to the workspace's owner
 * (`/api/workspaces/<id>/agent-key`) and Settings shows it (#417).
 *
 * @remarks
 * The key itself is in one answer alone, the one to the act that made it; the server keeps no readable copy.
 */

/** Who set the key kept, and when. */
export interface AgentKeySet {
  /** The name of the person, or of the command that did. */
  readonly by: string;
  /** ISO 8601 with its zone. */
  readonly at: string;
}

/** Whether the workspace keeps a key, and where its agents connect. */
export interface AgentKeyState {
  readonly state: 'none' | 'kept';
  /** Null while there is none, and for a key from before it was recorded who set it. */
  readonly set: AgentKeySet | null;
  /**
   * What names the key kept: another for each key, null while there is none.
   *
   * @remarks
   * An opaque text, made from neither the key nor its digest: an act on the key carries back the one it was done over.
   */
  readonly mark: string | null;
  /** Where agents connect: the copy's own address, one for all its workspaces, since the key says which it opens. */
  readonly address: string;
}

/** A key just made, readable this once, with the state after it. */
export interface AgentKeyMade extends AgentKeyState {
  readonly key: string;
}

/**
 * Why an act on the key is refused, and nothing changed: the person is in the workspace and not its owner; there is no
 * such workspace, or the person is not in it; the key is not the one the act was done over, or none, since it was
 * issued, replaced or removed meanwhile.
 */
export type AgentKeyRefusalKind = 'notOwner' | 'gone' | 'changed';
