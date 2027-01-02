// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's own plan with its line held, as a pull or another's save holds it, so a test may change who asks while
 * what they asked for stands behind it.
 */
import type { PlanService } from '../src/application/refresh.ts';
import { folder, KeptReports, services } from './serving.ts';

/** The plan of the workspace in memory, built, with nobody in its line. */
export async function standingPlan(): Promise<PlanService> {
  const { plan } = await services(folder(), new KeptReports());
  await plan.last();
  return plan;
}

/** Comes once the plan is read next: whoever reads it stands in the line by then. */
function nextRead(plan: PlanService): Promise<void> {
  const [{ promise, resolve }, last, ground] = [
    Promise.withResolvers<undefined>(),
    plan.last.bind(plan),
    plan.ground.bind(plan),
  ];
  const standing = <Read>(read: Promise<Read>): Promise<Read> => {
    resolve(undefined);
    return read;
  };
  plan.last = (waited) => standing(last(waited));
  plan.ground = () => standing(ground());
  return promise;
}

/**
 * The answer to what is asked while the line of the plan is held: `meanwhile` is done once the asker stands in it, and
 * the line goes on after.
 */
export async function askedWhileHeld<Answer>(
  plan: PlanService,
  ask: () => Promise<Answer>,
  meanwhile: () => unknown,
): Promise<Answer> {
  const [held, free] = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()];
  const holding = plan.rebuiltAfter(
    () => {
      held.resolve(undefined);
      return free.promise;
    },
    () => Promise.resolve(),
  );
  await held.promise;
  const [reading, answer] = [nextRead(plan), ask()];
  await reading;
  await meanwhile();
  free.resolve(undefined);
  await holding;
  return answer;
}
