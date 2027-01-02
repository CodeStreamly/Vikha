// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The links to a file of the data in memory, and the use cases over them. */
import type { HistoryLine } from '../src/application/agentKeyPorts.ts';
import type { FileLink, FileLinkStore, GivenFile, LinkTimes } from '../src/application/fileLinkPorts.ts';
import { FileLinks } from '../src/application/fileLinks.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';

/** A link to the file of the first workspace, asked for through Dana's client, unless changed. */
export function makeFileLink(over: Partial<FileLink> = {}): FileLink {
  return { workspace: 'workspace-1', of: 'workspace', project: null, grant: 'client-2', key: null, ...over };
}

/** The links in memory by their digests, and the lines they left in the histories, each with its workspace. */
export class MemoryFileLinks implements FileLinkStore {
  readonly links = new Map<string, FileLink>();
  readonly #ends = new Map<string, number>();
  readonly lines: (HistoryLine & { readonly workspace: string })[] = [];
  /** The moments of the files of everything that were given and are remembered. */
  dumps: readonly string[] = [];
  /** Why the next line is not kept; null: it is. */
  failure: Error | null = null;

  /** Keep the link, and forget the files given too long ago. */
  keep(digest: string, link: FileLink, { until, remembered }: LinkTimes): Promise<void> {
    this.dumps = this.dumps.filter((at) => Date.parse(at) > remembered * 1000);
    this.links.set(digest, link);
    this.#ends.set(digest, until);
    return Promise.resolve();
  }

  /** The link, once. */
  take(digest: string, now: number): Promise<FileLink | null> {
    const [link, end] = [this.links.get(digest), this.#ends.get(digest) ?? 0];
    this.links.delete(digest);
    return Promise.resolve(link === undefined || end <= now ? null : link);
  }

  /** Keep the line, and the moment of a file of everything. */
  give({ workspace, dumpAt }: GivenFile, line: HistoryLine): Promise<void> {
    if (this.failure !== null) return Promise.reject(this.failure);
    this.lines.push({ ...line, workspace });
    if (dumpAt !== null) this.dumps = [...this.dumps, dumpAt];
    return Promise.resolve();
  }

  /** Whether a file of everything of this moment was given. */
  hasGiven(dumpAt: string): Promise<boolean> {
    return Promise.resolve(this.dumps.includes(dumpAt));
  }
}

/** The use cases over this store and now, the n-th link's secret `secret-n`. */
export function fileLinksOver(store: FileLinkStore = new MemoryFileLinks(), moment = new StoppedMoment()): FileLinks {
  return new FileLinks({ store, secrets: new CountingSecrets(), moment });
}
