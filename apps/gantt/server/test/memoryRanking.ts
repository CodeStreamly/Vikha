// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page that ranks the projects and what is kept of it, in memory, as every server of a workspace has it. */
import { isDeepStrictEqual } from 'node:util';
import type { ErrorReporter, Priorities } from '../src/application/ports.ts';
import type { RankingRead, RankingStore } from '../src/application/projectRankingPorts.ts';
import { SystemMoment } from '../src/infrastructure/secrets.ts';

/** The priorities as last kept by any server, and how often what is kept changed. */
export class MemoryRanking implements RankingStore {
  ranks: Readonly<Record<string, number>> = {};
  changes = 0;
  /** When the page was read for them, in seconds since the epoch. */
  #moment = 0;

  /** As last kept; none before that. */
  read(): Promise<Readonly<Record<string, number>>> {
    return Promise.resolve(this.ranks);
  }

  /** Kept in place of those before, unless a later reading was kept already. */
  keep(ranks: Readonly<Record<string, number>>, moment: number): Promise<void> {
    if (!(moment >= this.#moment)) return Promise.resolve();
    this.#moment = moment;
    if (!isDeepStrictEqual(ranks, this.ranks)) this.changes += 1;
    this.ranks = ranks;
    return Promise.resolve();
  }
}

/** The page read so, what is kept of it in memory, and where a failure to read it is told. */
export function makeRanking(read: Priorities['read'], reporter: ErrorReporter): RankingRead {
  return {
    page: { address: 'https://acme.example/ranks', read },
    kept: new MemoryRanking(),
    moment: new SystemMoment(),
    reporter,
  };
}
