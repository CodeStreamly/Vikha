// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A database that is away from the moment a save is kept: what is read after it fails, as the save itself did not. */
import { z } from 'zod';
import { StoreAwayError } from '../src/application/ports.ts';
import type { AnswerAt } from './hostBrowser.ts';

/** What is asked of something a test has in memory: of what, and by which method. */
type Ask = readonly [of: object, method: string];

/** The method, over what it is of. */
function bound([of, method]: Ask): (...args: readonly unknown[]) => unknown {
  const does: unknown = Reflect.get(of, method);
  if (typeof does !== 'function') throw new TypeError(`Nothing is asked by ${method}`);
  return (...args): unknown => Reflect.apply(does, of, args);
}

/** From when this save is kept on, the database is away for each of these asks; what this answers brings it back. */
export function awayAfter(save: Ask, ...asks: readonly Ask[]): () => void {
  const [keep, answers] = [bound(save), asks.map((ask) => [ask, bound(ask)] as const)];
  const away = (): Promise<never> => Promise.reject(new StoreAwayError('The database is away'));
  Reflect.set(...save, async (...args: readonly unknown[]): Promise<unknown> => {
    const kept = await keep(...args);
    for (const ask of asks) Reflect.set(...ask, away);
    return kept;
  });
  return () => {
    for (const [ask, answer] of answers) Reflect.set(...ask, answer);
  };
}

/** What came of a save: the answer's status, what it says, and whether the save was kept. */
export type Came = readonly [status: number, said: string, isKept: boolean];

/** A save of this kind, and what came of it. */
export type Save = readonly [name: string, came: () => Promise<Came>];

/** What the answer says went wrong. */
const saidIn = (body: unknown): string => z.object({ error: z.string() }).parse(body).error;

/** What came of a save answered so. */
export const cameOf = ({ status, body }: Pick<AnswerAt, 'status' | 'body'>, isKept: boolean): Came => [
  status,
  saidIn(body),
  isKept,
];

/** What comes of a save that may have been kept, and was. */
export const MAYBE_KEPT: Came = [500, 'no answer from the server, so it is not known whether it was kept', true];

/** What comes of one that was not. */
export const NOT_KEPT: Came = [503, "Vikha's database did not answer in time: try again in a minute", false];
