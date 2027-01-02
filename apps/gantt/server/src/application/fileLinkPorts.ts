// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where the links to a file of the data are kept, and what each one is of. */
import type { HistoryLine } from './agentKeyPorts.ts';

/** What a file of the data is of: a workspace, one project of it, or everything the copy holds. */
type FileOf = 'workspace' | 'project' | 'everything';

/** Through what an agent asked for a file: a client's grant by its id, or the workspace's key by its SHA-256; the other is null. */
export interface AskedThrough {
  readonly grant: string | null;
  readonly key: string | null;
}

/** A link to a file of the data: the workspace the agent asked in, what the file is of, and through what it was asked for. */
export interface FileLink extends AskedThrough {
  readonly workspace: string;
  readonly of: FileOf;
  /** The id of the one project the file is of; null for any other file. */
  readonly project: string | null;
}

/** When a link is made and when it ends, in seconds since the epoch. */
export interface LinkTimes {
  readonly now: number;
  readonly until: number;
  /** Since when the files of everything that were given are remembered. */
  readonly remembered: number;
}

/** A file about to be given: by the link of this digest, asked for in this workspace. */
export interface GivenFile {
  readonly digest: string;
  readonly workspace: string;
  /** The moment of a file of everything, ISO 8601 in UTC; null for any other. */
  readonly dumpAt: string | null;
}

/** The links of the whole copy, each by the digest of its secret alone. */
export interface FileLinkStore {
  /**
   * Keep a new link; those that ended by now are kept no more, but the ones that gave a file of everything remembered
   * still.
   *
   * @throws RefusedError when the workspace was deleted meanwhile.
   */
  keep(digest: string, link: FileLink, times: LinkTimes): Promise<void>;
  /**
   * Take the link with this digest, as opened now; null when there is none, it was taken before or it ended.
   *
   * @invariant Of two who take it at once, one is given it.
   */
  take(digest: string, now: number): Promise<FileLink | null>;
  /**
   * Keep that this file is given: the line in the history of its workspace and the moment of a file of everything, both
   * or neither.
   */
  give(given: GivenFile, line: HistoryLine): Promise<void>;
  /** Whether a file of everything of this moment was given, among those remembered. */
  hasGiven(dumpAt: string): Promise<boolean>;
}
