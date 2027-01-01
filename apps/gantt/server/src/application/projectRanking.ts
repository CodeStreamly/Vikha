// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The priorities of the projects: read from the page that ranks them on a pull, and as kept at any other time. */
import { prioritiesNote } from '../domain/pullFailure.ts';
import type { RankingRead } from './projectRankingPorts.ts';

/** The page of a workspace; none where nothing ranks its projects. */
type Ranking = RankingRead | null | undefined;

/** As last read by any server; none where no page ranks the projects. */
export async function rankingKept(ranking: Ranking): Promise<Readonly<Record<string, number>>> {
  return ranking ? ranking.kept.read() : {};
}

/**
 * Read the page again and keep what it says, or note why it was not read; what it answered goes to the error report
 * alone.
 *
 * @throws When what was read could not be kept, as every save does: that is no failure of the page.
 */
export async function pullRanking(ranking: Ranking, notes: string[]): Promise<void> {
  if (!ranking) return;
  const moment = ranking.moment.seconds();
  const read = await readFrom(ranking, notes);
  if (read !== null) await ranking.kept.keep(read, moment);
}

/** What the page says now; null, with a note why, when it was not read. */
async function readFrom({ page, reporter }: RankingRead, notes: string[]): Promise<Record<string, number> | null> {
  try {
    return await page.read();
  } catch (error) {
    reporter.report(error, { action: 'read the priorities' });
    notes.push(prioritiesNote(error));
    return null;
  }
}
