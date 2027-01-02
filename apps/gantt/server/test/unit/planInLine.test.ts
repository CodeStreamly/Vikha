// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The line of the plan: a save is made once whoever makes it was made sure of, over the plan at hand, and a reading is
 * told when a pull or a save had to end before it; neither waits for itself, however many pulls stand before it.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { BY_ITSELF, holdingStill, NoLongerInError, type Asker, type HeldStill } from '../../src/application/author.ts';
import { planToRead, planToSave } from '../../src/application/planAsked.ts';
import { PlanService } from '../../src/application/refresh.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { makeEmail } from '../factories.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makePulling, type Pulling } from '../pulling.ts';
import { askerWith, taskAskerBy } from '../savers.ts';
import { KeptReports } from '../serving.ts';
import { loadedPayments } from '../support.ts';

/** Longer than any of these takes: a step that waits for itself ends here, red. */
const BOUND = { timeout: 3_000 };

/** What one is told who is in the workspace no more. */
const OUT = 'You are not in this workspace';

/** The rights of this person, Dana unless named, now, and how it is made sure of them in the line. */
async function rightsOf({ team }: Pulling, email = makeEmail()): Promise<readonly [Rights, HeldStill]> {
  const rights = await team.rightsNow(email);
  assert.ok(rights !== null);
  return [rights, holdingStill(rights, OUT, (ground) => team.rightsNow(email, ground))];
}

/** Work that stands in line behind two pulls, with this done before the second of them ends: what came of it. */
async function behindTwo<T>(
  pulling: Pulling,
  work: () => Promise<T>,
  meanwhile: () => Promise<void> = () => Promise.resolve(),
): Promise<T | string> {
  const endFirst = await pulling.pullBegun();
  const second = pulling.pullBegun();
  await new Promise(setImmediate);
  const done = work().catch((error: unknown) => String(error));
  await endFirst();
  const endSecond = await second;
  await meanwhile();
  await endSecond();
  return done;
}

test('AC4: a save in the line behind two pulls is made, and the plan is read after it', BOUND, async () => {
  const pulling = await makePulling();
  const [, heldStill] = await rightsOf(pulling);
  const saved = await behindTwo(pulling, () => pulling.plans.rebuiltAfter(() => Promise.resolve('saved'), heldStill));
  assert.deepEqual([saved, (await pulling.plans.last()).plan.projects.length > 0], ['saved', true]);
});

test('AC4: a save of the owner in the line is made, whatever the plan holds by then', BOUND, async () => {
  const pulling = await makePulling();
  const [, heldStill] = await rightsOf(pulling, makeEmail('nadia'));
  const saved = await behindTwo(pulling, () => pulling.plans.rebuiltAfter(() => Promise.resolve('saved'), heldStill));
  assert.equal(saved, 'saved');
});

test('AC4: a save over the plan behind two pulls is given the plan', BOUND, async () => {
  const pulling = await makePulling();
  const [rights, heldStill] = await rightsOf(pulling);
  const given = await behindTwo(pulling, () => planToSave(pulling.plans, { rights, heldStill }));
  assert.ok(typeof given === 'object');
  assert.deepEqual(given.built.plan, (await pulling.plans.last()).plan);
});

test(
  'AC4: a task made, changed and commented on in an agent’s words behind two pulls is saved and told',
  BOUND,
  async () => {
    const pulling = await makePulling();
    const { tasks } = pulling;
    const asker = taskAskerBy('dev-1');
    const told = await behindTwo(pulling, async () => {
      const said = { task: { title: 'Cart', project: 'Harbor' }, comment: null };
      const { key } = (await tasks.addSaid(asker, said)).item;
      const { fields } = await tasks.changeSaid(asker, key, { task: { title: 'Pay' }, comment: null });
      const { item, comment } = await tasks.comment(asker, key, { text: 'Ready?' });
      return [item.key, item.title, fields, comment.id];
    });
    assert.deepEqual(told, ['ACME-1', 'Pay', [{ field: 'title', isByVikha: false }], 'said-1']);
  },
);

test('AC3: a reading behind two pulls comes with the rights held once they have ended', BOUND, async () => {
  const pulling = await makePulling();
  const [rights] = await rightsOf(pulling);
  const again = async (): Promise<Asker> => ({ rights: (await rightsOf(pulling))[0], email: null });
  const read = await behindTwo(
    pulling,
    () => planToRead(pulling.plans, { ...askerWith(rights), again }),
    () => pulling.setDana({ role: 'client' }),
  );
  assert.ok(typeof read === 'object');
  assert.deepEqual(
    [rights, read.asker.rights].map(({ told }) => told.member?.role),
    ['manager', 'client'],
  );
});

test(
  'AC1: one who left while two pulls stood before their save has nothing saved, and the line goes on',
  BOUND,
  async () => {
    const pulling = await makePulling();
    const [, heldStill] = await rightsOf(pulling);
    const saves: string[] = [];
    const save = (): Promise<unknown> =>
      pulling.plans.rebuiltAfter(() => Promise.resolve(saves.push('saved')), heldStill);
    const refused = await behindTwo(pulling, save, () => pulling.setDana({ state: 'left' }));
    assert.deepEqual([refused, saves], [String(new NoLongerInError(OUT)), []]);
    assert.ok((await pulling.plans.last()).plan.projects.length > 0);
  },
);

/** Whether a reading is told that it waited, asked once this is under way. */
async function isTold(plans: Pulling['plans'], begun: readonly Promise<unknown>[]): Promise<boolean> {
  let isWaited = false;
  const read = plans.last(() => {
    isWaited = true;
    return Promise.resolve();
  });
  await Promise.all([...begun, read]);
  return isWaited;
}

test('a reading is told when a save or the payments drawn again went before it, and not when a reading did', async () => {
  const { plans } = await makePulling();
  const save = (): Promise<unknown> =>
    plans.rebuiltAfter(
      () => Promise.resolve(),
      () => Promise.resolve(),
    );
  assert.deepEqual(
    [
      await isTold(plans, [save()]),
      await isTold(plans, [plans.reloadPayments()]),
      await isTold(plans, [plans.last(), plans.ground()]),
      await isTold(plans, []),
    ],
    [true, true, false, false],
  );
});

test('a reading behind a save that failed is told that it waited too', async () => {
  const { plans } = await makePulling();
  const save = plans.rebuiltAfter(
    () => Promise.reject(new Error('refused')),
    () => Promise.resolve(),
  );
  assert.equal(await isTold(plans, [assert.rejects(save, /refused/u)]), true);
});

test('AC4: a save of the owner is made where the plan cannot be drawn, as no plan is asked for', async () => {
  const pulling = await makePulling({ isDrawn: false });
  const [, heldStill] = await rightsOf(pulling, makeEmail('nadia'));
  assert.equal(await pulling.plans.rebuiltAfter(() => Promise.resolve('saved'), heldStill), 'saved');
});

test('a save is made sure of over the plan at hand, drawn first where there is none yet', async () => {
  const { plans } = await makePulling();
  const grounds: number[] = [];
  const heldStill: HeldStill = async (ground) => void grounds.push((await ground()).projects.length);
  await plans.rebuiltAfter(() => Promise.resolve(), heldStill);
  assert.deepEqual(grounds, [(await plans.last()).plan.projects.length]);
});

test('a save is made sure of over the plan at hand without its payments being read again', async () => {
  const sources = makePlanSources(await loadedPayments());
  const plans = new PlanService(sources);
  await plans.last();
  const read = vi.spyOn(sources.payments, 'all');
  const heldStill: HeldStill = async (ground) => {
    await ground();
    throw new NoLongerInError(OUT);
  };
  await assert.rejects(
    plans.rebuiltAfter(() => Promise.resolve(), heldStill),
    { message: OUT },
  );
  assert.equal(read.mock.calls.length, 0);
});

test('a plan that cannot be drawn after a save is reported and costs the save nothing, and the last one stays', async () => {
  const [sources, reporter, away] = [makePlanSources(await loadedPayments()), new KeptReports(), new Error('away')];
  const { tasks } = sources;
  let isAway = false;
  const read = (): ReturnType<typeof tasks.tasks> => (isAway ? Promise.reject(away) : tasks.tasks());
  const plans = new PlanService({ ...sources, reporter, tasks: { ...tasks, tasks: read } });
  const before = (await plans.last()).plan;
  isAway = true;
  assert.equal(await plans.rebuiltAfter(() => Promise.resolve('saved'), BY_ITSELF.heldStill), 'saved');
  assert.deepEqual(reporter.reports, [[away, { action: 'draw the plan again after a save' }]]);
  assert.deepEqual((await plans.ground()).projects, before.projects);
});
