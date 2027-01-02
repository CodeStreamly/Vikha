// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Work asked by Dana that stands in line for the plan behind a step during which something changes: at its first wait,
 * at its second, and so on, each in a workspace of its own.
 *
 * @remarks
 * The workspace is `test/oneRight.ts`'s, and Dana may do everything in it until then. A wait is a reading of the plan
 * or a save that the plan is drawn again after; the last one tried is the last before the work is kept.
 */
import type { Prepared } from './changingWorks.ts';
import { makeEmail } from './factories.ts';
import { danaWith, EVERYTHING, pageAnswer, toolAnswer, type Answered, type DanaServed } from './oneRight.ts';

/** What changes in the workspace while the work stands in line. */
export type Meanwhile = (dana: DanaServed) => Promise<void> | void;

/** What is asked for at a door, and what was done before. */
type Asked<Part extends 'page' | 'tool'> = Pick<Prepared, Part | 'before'>;

/** What is asked, bound to its door: on the page, or through an agent. */
export interface Asking extends Pick<Prepared, 'before'> {
  readonly ask: (dana: DanaServed) => Promise<Answered>;
}

/** What came of the work: its answer, and whether anything was kept. */
export type Outcome = readonly [answer: Answered, isKept: boolean];

/** More waits than any work has on its way. */
const MOST_WAITS = 9;

/** What the workspace keeps, its plan as this reads it, as one text to compare. */
export async function keptNow({ kept }: DanaServed, plan: DanaServed['kept']['plan']['last']): Promise<string> {
  const notes = await kept.notes.of(makeEmail());
  return JSON.stringify([(await plan()).plan, await kept.settings.read(), await kept.work.read(), notes]);
}

/**
 * Make the wait of this number, from one, stand in line behind a step that does this; answers what is kept as that wait
 * began, null while it has not, and what is kept now.
 */
function holding(
  dana: DanaServed,
  at: number,
  meanwhile: Meanwhile,
): readonly [() => string | null, () => Promise<string>] {
  const { plan } = dana.kept;
  const [last, rebuiltAfter] = [plan.last.bind(plan), plan.rebuiltAfter.bind(plan)];
  let [waits, before]: [number, string | null] = [0, null];
  const standing = async (): Promise<void> => {
    waits += 1;
    if (waits !== at) return;
    before = await keptNow(dana, last);
    void rebuiltAfter(
      async () => meanwhile(dana),
      () => Promise.resolve(),
    );
  };
  plan.last = async (...asked) => {
    await standing();
    return last(...asked);
  };
  plan.rebuiltAfter = async (...asked) => {
    await standing();
    return rebuiltAfter(...asked);
  };
  return [() => before, () => keptNow(dana, last)];
}

/** What came of the work with this wait held; null when it had no such wait before it was kept. */
async function outcomeAt(at: number, { before, ask }: Asking, meanwhile: Meanwhile): Promise<Outcome | null> {
  const dana = await danaWith(EVERYTHING);
  await before?.(dana.kept);
  const atFirst = await keptNow(dana, () => dana.kept.plan.last());
  const [whenHeld, now] = holding(dana, at, meanwhile);
  const answer = await ask(dana);
  return whenHeld() === atFirst ? [answer, (await now()) !== atFirst] : null;
}

/** What comes of what is asked, each different outcome of its waits once. */
export async function outcomes(asking: Asking, meanwhile: Meanwhile): Promise<readonly Outcome[]> {
  const found = new Map<string, Outcome>();
  for (let at = 1; at <= MOST_WAITS; at += 1) {
    const outcome = await outcomeAt(at, asking, meanwhile);
    if (outcome === null) return [...found.values()];
    found.set(JSON.stringify(outcome), outcome);
  }
  throw new Error('The work waits more often than is tried');
}

/** What is answered to what is asked once it was kept, a step that does this standing in line right behind its save. */
export async function answeredBehind({ before, ask }: Asking, meanwhile: Meanwhile): Promise<Outcome> {
  const dana = await danaWith(EVERYTHING);
  await before?.(dana.kept);
  const { plan } = dana.kept;
  const [rebuiltAfter, atFirst] = [plan.rebuiltAfter.bind(plan), await keptNow(dana, () => plan.last())];
  plan.rebuiltAfter = async (...asked) => {
    const saved = await rebuiltAfter(...asked);
    void rebuiltAfter(
      async () => meanwhile(dana),
      () => Promise.resolve(),
    );
    return saved;
  };
  const answer = await ask(dana);
  return [answer, (await keptNow(dana, () => plan.last())) !== atFirst];
}

/** The work as Dana asks for it on the page. */
export const askedOnPage = ({ page, ...work }: Asked<'page'>): Asking => ({
  ...work,
  ask: (dana) => pageAnswer(dana, page),
});

/** The work as her agent asks for it, or one that holds this token or key. */
export const askedByAgent = ({ tool, ...work }: Asked<'tool'>, token?: string): Asking => ({
  ...work,
  ask: (dana) => toolAnswer(dana, { tool }, token),
});

/** What comes of the work on the page, each different outcome of its waits once. */
export const onPage = (work: Asked<'page'>, meanwhile: Meanwhile): Promise<readonly Outcome[]> =>
  outcomes(askedOnPage(work), meanwhile);

/** What comes of the work asked by Dana's agent, or by one that holds this key, each different outcome of its waits once. */
export const byAgent = (work: Asked<'tool'>, meanwhile: Meanwhile, key?: string): Promise<readonly Outcome[]> =>
  outcomes(askedByAgent(work, key), meanwhile);
