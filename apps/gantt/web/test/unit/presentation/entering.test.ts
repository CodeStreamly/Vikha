// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who enters a change in a workspace whose plan has nobody to choose from: the page names the person signed in, so
 * GanttApp never asks for a choice out of nobody.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import type { SignedInHere } from '../../../src/presentation/signedIn.ts';
import { prepare, type ServerPlan } from '../../../src/domain/plan.ts';
import { makeDrawn, makeHost, makePageDeps } from '../../drawing.ts';
import { makeEmail, plan } from '../../fixtures.ts';
import { makeSignedInHere } from '../../signingIn.ts';

/** The owner of a workspace who is nobody on its team, entered by name. */
const BY_NAME = { name: 'Nadia', email: null, member: null };

/** A plan with one person on it. */
function peopled(): ServerPlan {
  return { ...plan(), people: [{ id: 'dev-1', name: 'Dana Reyes', short: 'Dana', norm: 40 }] };
}

/** The page mounted for this person, with nothing drawn yet; each refresh brings the next of these plans. */
function mounted(person: Partial<SignedInHere>, refreshes: readonly ServerPlan[]) {
  const drawn = makeDrawn();
  const plans = [...refreshes];
  const draw = mountPage({
    ...makePageDeps(makeHost(['root'], drawn)),
    signedIn: makeSignedInHere(person),
    onRefresh: () => Promise.resolve({ data: prepare(plans.shift() ?? plan()) }),
  });
  const read = (served: ServerPlan): void => {
    draw({ plan: served, strip: '', state: 'ready' }, null);
  };
  return { drawn, draw, read, refresh: () => drawn.props.at(-1)?.onRefresh?.() };
}

/** What a page draws as it opens for this person: loading, then this plan. */
function opened(person: Partial<SignedInHere>, first: ServerPlan) {
  const { drawn, draw, read } = mounted(person, []);
  draw('loading', null);
  read(first);
  return drawn;
}

/** Whom each draw names as the one who enters, and as the one who looks. */
function named({ props }: ReturnType<typeof makeDrawn>) {
  return props.map(({ author, viewer }) => [author, viewer]);
}

void test('with nobody on the plan the person entered by name is named as who enters, once the plan is read', () => {
  assert.deepEqual(named(opened(BY_NAME, plan())), [
    [undefined, undefined],
    ['Nadia', undefined],
  ]);
});

void test('one signed in by an account is named the same way, and still looks as their address', () => {
  const dana = { name: 'Dana Reyes', email: makeEmail('dana'), member: null };
  assert.deepEqual(named(opened(dana, plan())).at(-1), ['Dana Reyes', 'dana@acme.example']);
});

void test('with somebody on the plan one off the team is asked who they are, and one on it enters as themself', () => {
  const people = [BY_NAME, { member: 'dev-1' }];
  assert.deepEqual(
    people.map((person) => named(opened(person, peopled())).at(-1)),
    [
      [undefined, undefined],
      ['dev-1', undefined],
    ],
  );
});

void test('one on the team enters as themself with nobody on the plan too', () => {
  assert.deepEqual(named(opened({ member: 'dev-1' }, plan())).at(-1), ['dev-1', undefined]);
});

void test('a refresh that brings nobody keeps the name, and once one brought the first people the page asks', async () => {
  const { drawn, read, refresh } = mounted(BY_NAME, [plan(), peopled()]);
  read(plan());
  await refresh();
  const afterNobody = named({ ...drawn, props: [...drawn.props] }).at(-1);
  await refresh();
  assert.deepEqual(
    [afterNobody, named(drawn).at(-1)],
    [
      ['Nadia', undefined],
      [undefined, undefined],
    ],
  );
});

void test('a plan opened since with people on it is not drawn over by the one before it', async () => {
  const { drawn, read, refresh } = mounted(BY_NAME, [peopled()]);
  read(plan());
  read(peopled());
  await refresh();
  const counts = drawn.props.map((each) => each.data?.people.length);
  assert.deepEqual([counts.slice(0, 2), counts.lastIndexOf(0)], [[0, 1], 0]);
});

void test('a plan that could not be read, and a page with nobody signed in, name nobody', () => {
  const drawn = makeDrawn();
  const deps = makePageDeps(makeHost(['root'], drawn));
  mountPage({ ...deps, signedIn: makeSignedInHere(BY_NAME) })(
    { plan: null, strip: '', state: 'error', code: null },
    null,
  );
  mountPage(deps)({ plan: plan(), strip: '', state: 'ready' }, null);
  assert.deepEqual(named(drawn), [
    [undefined, undefined],
    [undefined, undefined],
  ]);
});
