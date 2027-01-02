// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Workspaces' agent keys in memory, and the use cases over them, for the tests of whoever holds or sets one. */
import type { AgentKeys, HistoryLine, KeptAgentKey, KeySet, KeyUnchanged } from '../src/application/agentKeyPorts.ts';
import { AgentKeyService } from '../src/application/agentKey.ts';
import { TeamAccess } from '../src/application/teamAccess.ts';
import type { CopyWorkspace } from '../src/application/workspace.ts';
import { NodeSecrets } from '../src/infrastructure/secrets.ts';
import type { Services } from '../src/interface/services.ts';
import { makeEmail } from './factories.ts';
import { MemoryMembers } from './memoryMembers.ts';

/** When every key of these tests is set. */
export const SET_AT = '2026-12-03T18:15:00Z';

/** Who sets a key in a test, and the line it leaves: Dana the first one, unless `over` says otherwise. */
export function makeKeySet(over: Partial<KeySet> = {}): KeySet {
  return { by: 'Dana', line: { by: makeEmail(), comment: '', summary: 'Agent key: issued' }, ...over };
}

/**
 * A workspace's agent key in memory: its digest, who set it, and the lines its changes left in the history.
 *
 * @remarks
 * The first key it keeps has the mark `mark-1`, the next one `mark-2`, and so on. With `isGone` set its workspace is
 * deleted, as the database finds it at the write.
 */
export class MemoryAgentKeys implements AgentKeys {
  digestKept: string | null;
  by: string | null = null;
  isGone = false;
  readonly log: HistoryLine[] = [];
  #turn: number;

  /** Keep this digest, nobody recorded as who set it, or none. */
  constructor(digest: string | null = null) {
    this.digestKept = digest;
    this.#turn = digest === null ? 0 : 1;
  }

  /** The kept digest. */
  digest(): Promise<string | null> {
    return Promise.resolve(this.digestKept);
  }

  /** Who set the key kept, at the tests' one moment, and its mark. */
  kept(): Promise<KeptAgentKey | null> {
    return Promise.resolve(this.#now());
  }

  /** Keep the digest unless one is kept. */
  add(digest: string, set: KeySet): Promise<KeptAgentKey | KeyUnchanged> {
    return Promise.resolve(this.#unlike(null) ?? this.#set(digest, set));
  }

  /** Keep the digest in place of the one with this mark. */
  replace(digest: string, set: KeySet, seen: string): Promise<KeptAgentKey | KeyUnchanged> {
    return Promise.resolve(this.#unlike(seen) ?? this.#set(digest, set));
  }

  /** Keep none in place of the one with this mark, with the line it leaves. */
  drop(line: HistoryLine, seen: string): Promise<KeyUnchanged | null> {
    const unlike = this.#unlike(seen);
    if (unlike === null) {
      [this.digestKept, this.by] = [null, null];
      this.log.push(line);
    }
    return Promise.resolve(unlike);
  }

  /** The key kept, as it may be told. */
  #now(): KeptAgentKey | null {
    return this.digestKept === null ? null : { by: this.by, at: SET_AT, mark: `mark-${String(this.#turn)}` };
  }

  /** Why nothing may change for one who saw the key with this mark, or none; null when it stands as they saw it. */
  #unlike(seen: string | null): KeyUnchanged | null {
    if (this.isGone) return 'gone';
    return (this.#now()?.mark ?? null) === seen ? null : 'changed';
  }

  /** Keep the digest and its line. */
  #set(digest: string, { by, line }: KeySet): KeptAgentKey {
    [this.digestKept, this.by] = [digest, by];
    this.#turn += 1;
    this.log.push(line);
    return { by, at: SET_AT, mark: `mark-${String(this.#turn)}` };
  }
}

/** The services of the workspace's agent key over these keys and its team, each key made as the server makes one. */
export function keyServed(
  workspace: CopyWorkspace,
  keys: AgentKeys,
  team: Pick<TeamAccess, 'memberOf' | 'isNameShut'> = new TeamAccess(workspace, new MemoryMembers()),
): Pick<Services, 'agentKeys' | 'agentKey'> {
  return { agentKeys: keys, agentKey: new AgentKeyService({ keys, workspace, team, secrets: new NodeSecrets() }) };
}
