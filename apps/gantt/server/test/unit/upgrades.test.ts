// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The upgrade plan: a copy gets the steps of the breaking releases after the version it runs and up to its target,
 * oldest first, and is sent to another version first when one is its floor or a required stop.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { planUpgrade, type ReleaseUpgrade, type UpgradePlan } from '../../src/domain/upgrades.ts';
import { makeReleaseUpgrade, makeUpgradeStep } from '../factories.ts';

/** Three breaking releases, out of order, each with one step named after it. */
function releases(over: Partial<Record<string, Partial<ReleaseUpgrade>>> = {}): ReleaseUpgrade[] {
  return ['1.5.0', '1.1.0', '1.3.0'].map((version) =>
    makeReleaseUpgrade({ version, steps: [makeUpgradeStep({ id: `step-${version}` })], ...over[version] }),
  );
}

/** The plan's steps as `<release>/<id>`, or its refusal. */
function stepsOf(plan: UpgradePlan): string[] | string {
  return plan.ok ? plan.steps.map(({ release, id }) => `${release}/${id}`) : plan.reason;
}

test('a copy gets the steps of every breaking release after its version and up to the target, oldest first', () => {
  assert.deepEqual(
    [
      stepsOf(planUpgrade(releases(), '1.0.0', '1.5.0')),
      stepsOf(planUpgrade(releases(), '1.1.0', '1.3.0')),
      stepsOf(planUpgrade(releases(), '1.2.0', '1.4.0')),
      stepsOf(planUpgrade(releases(), '1.3.0', '1.3.1')),
    ],
    [['1.1.0/step-1.1.0', '1.3.0/step-1.3.0', '1.5.0/step-1.5.0'], ['1.3.0/step-1.3.0'], ['1.3.0/step-1.3.0'], []],
  );
});

test('a target that is not newer than the copy gives an empty plan', () => {
  assert.deepEqual(
    [planUpgrade(releases(), '1.5.0', '1.5.0'), planUpgrade(releases(), '1.5.0', '1.1.0')],
    [
      { ok: true, steps: [], checks: [] },
      { ok: true, steps: [], checks: [] },
    ],
  );
});

test('a copy older than a due release allows is sent to the newest such floor first', () => {
  const floors = releases({ '1.3.0': { minFrom: '1.1.0' }, '1.5.0': { minFrom: '1.2.0' } });
  assert.deepEqual(
    [
      stepsOf(planUpgrade(floors, '1.0.0', '1.5.0')),
      stepsOf(planUpgrade(floors, '1.1.0', '1.3.0')),
      stepsOf(planUpgrade(floors, '1.2.0', '1.5.0')),
    ],
    [
      '1.5.0 needs a copy on 1.2.0 or newer; this one runs 1.0.0: upgrade to 1.2.0 first',
      ['1.3.0/step-1.3.0'],
      ['1.3.0/step-1.3.0', '1.5.0/step-1.5.0'],
    ],
  );
});

test('a floor of a release the copy already passed holds it back no more', () => {
  const passed = releases({ '1.1.0': { minFrom: '1.0.5' } });
  assert.deepEqual(stepsOf(planUpgrade(passed, '1.1.0', '1.5.0')), ['1.3.0/step-1.3.0', '1.5.0/step-1.5.0']);
});

test('a required stop between the copy and its target is installed first; the stop itself may be the target', () => {
  const stop = releases({ '1.3.0': { isStop: true } });
  assert.deepEqual(
    [
      stepsOf(planUpgrade(stop, '1.0.0', '1.5.0')),
      stepsOf(planUpgrade(stop, '1.0.0', '1.3.0')),
      stepsOf(planUpgrade(stop, '1.3.0', '1.5.0')),
    ],
    [
      '1.3.0 is a required stop: upgrade to 1.3.0 first, then to 1.5.0',
      ['1.1.0/step-1.1.0', '1.3.0/step-1.3.0'],
      ['1.5.0/step-1.5.0'],
    ],
  );
});

test('a version that is not a release is refused, whichever side it is on', () => {
  assert.deepEqual(
    [stepsOf(planUpgrade(releases(), 'latest', '1.5.0')), stepsOf(planUpgrade(releases(), '1.0.0', '1.5.0-rc.1'))],
    ["latest is not a release's version", "1.5.0-rc.1 is not a release's version"],
  );
});

test('the checks after the start come with their release, oldest first', () => {
  const check = (id: string) => ({ id, runs: 'shell' as const, what: 'Check the folder.', check: 'test -f .env' });
  const checked = releases({ '1.1.0': { postChecks: [check('a')] }, '1.3.0': { postChecks: [check('b')] } });
  const plan = planUpgrade(checked, '1.0.0', '1.5.0');
  assert.deepEqual(plan.ok ? plan.checks.map(({ release, id }) => `${release}/${id}`) : plan.reason, [
    '1.1.0/a',
    '1.3.0/b',
  ]);
});
