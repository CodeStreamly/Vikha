// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's agent key in its owner's hands (#417): whether one is kept, a first one issued, the one kept replaced
 * or removed; and the key the copy's command issues.
 *
 * @remarks
 * A key is answered once, by the act that made it, and kept as its digest alone. Each act is a line in the workspace's
 * history, kept together with it, which never holds the key. An act names the key the person saw, by its mark, or none:
 * when another is kept by then, or none, it is refused and changes nothing.
 *
 * @security the workspace's agent key - its owner alone, asked of the store at every act and read; whoever is not in
 * the workspace is refused as of one there is none of
 */
import type { AgentKeyRefusalKind } from '@vikha/domain';
import { roleIn } from '../domain/workspace.ts';
import type { Secrets } from './accessPorts.ts';
import type { AgentKeys, HistoryLine, KeptAgentKey, KeySet } from './agentKeyPorts.ts';
import type { SignedIn } from './signInPorts.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { CopyWorkspace } from './workspace.ts';

/** The person as an act on the key knows them. */
type KeyOwner = Pick<SignedIn, 'email' | 'name'>;

/** An act on the agent key that was refused, and why; nothing was changed. */
export class AgentKeyRefusedError extends Error {
  override readonly name = 'AgentKeyRefusedError';
  readonly kind: AgentKeyRefusalKind;

  /** Refused for this reason. */
  constructor(kind: AgentKeyRefusalKind) {
    super(REFUSED[kind]);
    this.kind = kind;
  }
}

/** What each refusal says, in English: the page has words of its own for the kinds it knows. */
const REFUSED: Readonly<Record<AgentKeyRefusalKind, string>> = {
  notOwner: "Only the workspace's owner manages its agent key",
  gone: 'There is no such workspace, or you are not in it',
  changed: 'The agent key was changed meanwhile, so nothing was done: try again to see it as it is now',
};

/** A key just made: itself, readable this once, and how it is kept. */
interface AgentKeyIssued {
  readonly key: string;
  readonly kept: KeptAgentKey;
}

/** What the use cases stand on: the workspace, who is in it, where its key is kept, and what makes one. */
interface KeyParts {
  readonly keys: AgentKeys;
  readonly workspace: Pick<CopyWorkspace, 'stored'>;
  readonly team: Pick<TeamAccess, 'memberOf' | 'isNameShut'>;
  readonly secrets: Pick<Secrets, 'secret' | 'digest'>;
}

/** What was done to the key, and by whom, as a line of the workspace's history. */
function lineOf(by: string, what: 'issued' | 'replaced' | 'removed'): HistoryLine {
  return { by, comment: '', summary: `Agent key: ${what}` };
}

/** The key set by this person, and the line it leaves. */
function setBy({ name, email }: KeyOwner, what: 'issued' | 'replaced'): KeySet {
  return { by: name, line: lineOf(email.toLowerCase(), what) };
}

/** The use cases of one workspace's agent key. */
export class AgentKeyService {
  readonly #parts: KeyParts;

  /** Over these parts. */
  constructor(parts: KeyParts) {
    this.#parts = parts;
  }

  /**
   * Who set the key kept, when, and its mark; null while there is none.
   *
   * @throws AgentKeyRefusedError to anybody but the owner, and when there is no workspace, as every act does.
   */
  async kept(person: KeyOwner): Promise<KeptAgentKey | null> {
    await this.#ownersOnly(person);
    return this.#parts.keys.kept();
  }

  /**
   * The workspace's first key, readable this once.
   *
   * @throws AgentKeyRefusedError also when the person saw a key, or one is kept: a page behind another stops none.
   */
  async issue(person: KeyOwner, seen: string | null): Promise<AgentKeyIssued> {
    await this.#ownersOnly(person);
    if (seen !== null) throw new AgentKeyRefusedError('changed');
    return this.#set(null, setBy(person, 'issued'));
  }

  /**
   * The next key, readable this once; the one seen stops working at once.
   *
   * @throws AgentKeyRefusedError also when the key kept is not the one the person saw.
   */
  async replace(person: KeyOwner, seen: string | null): Promise<AgentKeyIssued> {
    await this.#ownersOnly(person);
    if (seen === null) throw new AgentKeyRefusedError('changed');
    return this.#set(seen, setBy(person, 'replaced'));
  }

  /**
   * The key seen kept no more, and it stops working at once.
   *
   * @throws AgentKeyRefusedError as {@link AgentKeyService.replace}.
   */
  async remove(person: KeyOwner, seen: string | null): Promise<void> {
    await this.#ownersOnly(person);
    const line = lineOf(person.email.toLowerCase(), 'removed');
    const unchanged = seen === null ? 'changed' : await this.#parts.keys.drop(line, seen);
    if (unchanged !== null) throw new AgentKeyRefusedError(unchanged);
  }

  /**
   * A new key, readable this once, in place of the last, if any, set by a command run on the copy itself.
   *
   * @throws AgentKeyRefusedError when the workspace was deleted, or its key was changed while the command ran.
   */
  async anew(command: string): Promise<string> {
    const kept = await this.#parts.keys.kept();
    const line = lineOf(command, kept === null ? 'issued' : 'replaced');
    return (await this.#set(kept?.mark ?? null, { by: command, line })).key;
  }

  /** A new key in place of the one seen, or the first when none was, answered as this very write kept it. */
  async #set(seen: string | null, set: KeySet): Promise<AgentKeyIssued> {
    const [{ key, digest }, { keys }] = [this.#made(), this.#parts];
    const kept = await (seen === null ? keys.add(digest, set) : keys.replace(digest, set, seen));
    if (typeof kept === 'string') throw new AgentKeyRefusedError(kept);
    return { key, kept };
  }

  /** A new key and the digest it is kept as. */
  #made(): { readonly key: string; readonly digest: string } {
    const key = this.#parts.secrets.secret();
    return { key, digest: this.#parts.secrets.digest(key) };
  }

  /**
   * Refuse anybody but the owner of the workspace as its store has it now: a member as such, the rest as of none, a name
   * that opens it no more among them, the owner's too.
   */
  async #ownersOnly({ email }: KeyOwner): Promise<void> {
    const { workspace, team } = this.#parts;
    const stored = await workspace.stored();
    if (stored === null || (await team.isNameShut(email))) throw new AgentKeyRefusedError('gone');
    if (roleIn(stored.settings, email) === 'owner') return;
    const member = await team.memberOf(email);
    throw new AgentKeyRefusedError(member?.state === 'active' ? 'notOwner' : 'gone');
  }
}
