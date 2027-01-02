// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links an agent is given to a file of the data: each gives its file once, for ten minutes.
 *
 * @remarks
 * The file is made when its link is opened, so nothing of the data waits anywhere. Who may have it is judged at both
 * moments, before these (`interface/agentCopies.ts`, `interface/fileLinks.ts`).
 *
 * @security whoever holds a link - its secret is kept as a digest alone, and opens one file one time
 */
import type { HistoryLine } from './agentKeyPorts.ts';
import type { FileLink, FileLinkStore, GivenFile } from './fileLinkPorts.ts';
import type { Moment, Secrets } from './ports.ts';

/** How long a link works: ten minutes. */
const LINK_SECONDS = 600;

/** How long a file of everything that was given is remembered, for whoever saves it to say so: a day. */
const REMEMBERED_SECONDS = 86_400;

/** What the links go through. */
interface LinkParts {
  readonly store: FileLinkStore;
  readonly secrets: Pick<Secrets, 'secret' | 'digest'>;
  readonly moment: Moment;
}

/** A link just made: the secret in it, and the second since the epoch it ends. */
interface MadeLink {
  readonly secret: string;
  readonly until: number;
}

/** A link that was opened, known by the digest of its secret. */
export interface TakenLink extends FileLink {
  readonly digest: string;
}

/** Makes the links and takes each once. */
export class FileLinks {
  readonly #parts: LinkParts;

  /** Over this store, these secrets and now. */
  constructor(parts: LinkParts) {
    this.#parts = parts;
  }

  /**
   * A new link to this file.
   *
   * @throws RefusedError when the workspace was deleted meanwhile.
   */
  async make(link: FileLink): Promise<MadeLink> {
    const { store, secrets, moment } = this.#parts;
    const [secret, now] = [secrets.secret(), moment.seconds()];
    const until = now + LINK_SECONDS;
    await store.keep(secrets.digest(secret), link, { now, until, remembered: now - REMEMBERED_SECONDS });
    return { secret, until };
  }

  /** What the link with this secret is to, which it gives no more; null when it gives nothing. */
  async take(secret: string): Promise<TakenLink | null> {
    const { store, secrets, moment } = this.#parts;
    const digest = secrets.digest(secret);
    const link = await store.take(digest, moment.seconds());
    return link === null ? null : { ...link, digest };
  }

  /** Keep that the file is given, in the history of the workspace it was asked for in. */
  given(file: GivenFile, line: HistoryLine): Promise<void> {
    return this.#parts.store.give(file, line);
  }

  /** Whether a file of everything of this moment was given in the last day. */
  hasGiven(dumpAt: string): Promise<boolean> {
    return this.#parts.store.hasGiven(dumpAt);
  }
}
