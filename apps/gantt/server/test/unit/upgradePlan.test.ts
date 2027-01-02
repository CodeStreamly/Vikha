// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * `upgrade-plan <from> <to>`: the release's upgrade manifest in, the steps for `deploy/upgrade.sh` out, as records of
 * NUL-ended fields; the repository's own upgrade files give a copy on 0.7.0 and one on 0.8.0 the steps of 0.9.0.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'vitest';
import { main } from '../../src/commands.ts';
import { upgradePlanCommand } from '../../src/interface/upgradePlan.ts';
import { REPOSITORY } from '../support.ts';

/** The repository's upgrade files joined as `scripts/bundle.sh` joins them: `{"releases": [<each file>]}`. */
function manifest(): string {
  const folder = new URL('deploy/upgrades/', REPOSITORY);
  const files = readdirSync(folder).filter((name) => name.endsWith('.json'));
  return `{"releases":[${files.map((name) => readFileSync(new URL(name, folder), 'utf8')).join(',')}]}`;
}

/** What the command printed, said and returned for the arguments and the manifest. */
async function run(args: readonly string[], input: string) {
  const [printed, said]: [string[], string[]] = [[], []];
  const code = await upgradePlanCommand(args, {
    input: () => Promise.resolve(input),
    print: (text) => printed.push(text),
    say: (line) => said.push(line),
  });
  return { code, printed: printed.join(''), said };
}

/** The records of a plan, each a list of its seven fields. */
function records(printed: string): string[][] {
  const fields = printed.split('\0').slice(0, -1);
  return Array.from({ length: fields.length / 7 }, (_, index) => fields.slice(index * 7, index * 7 + 7));
}

/** A run's world that reads the repository's manifest and keeps what is printed. */
function makeWorld(printed: string[]) {
  const stop = new AbortController().signal;
  return {
    env: {},
    say: () => 0,
    stop,
    input: () => Promise.resolve(manifest()),
    print: (text: string) => printed.push(text),
  };
}

/** The old names of the migrations that 0.9.0 recorded under new ones. */
const OLD_NAMES = [
  '0001_settings',
  '0002_payments',
  '0003_payment_without_date',
  '0004_monthly_fee_by_contract',
  '0005_costs',
  '0006_referrals_are_not_receivables',
  '0007_night_updates',
  '0008_agent_key',
];

test('a copy on 0.7.0 and one on 0.8.0 are both given every step of 0.9.0, each checked on the copy first', async () => {
  const [seven, eight] = [await run(['0.7.0', '0.9.0'], manifest()), await run(['0.8.0', '0.9.0'], manifest())];
  const ids = (printed: string) => records(printed).map(([kind, id]) => `${kind ?? ''} ${id ?? ''}`);
  const expected = [...OLD_NAMES.map((name) => `step 0.9.0/rename-${name}`), 'check 0.9.0/no-old-migration-names'];
  assert.deepEqual([seven.code, ids(seven.printed), eight.code, ids(eight.printed)], [0, expected, 0, expected]);
});

test('a copy already on 0.9.0 is given no step of it', async () => {
  assert.deepEqual(await run(['0.9.0', '0.9.1'], manifest()), { code: 0, printed: '', said: [] });
});

test('AC3: an edge build is planned to every upgrade file newer than the copy, and to none past its own', async () => {
  const ids = (printed: string) => records(printed).map(([kind, id]) => `${kind ?? ''} ${id ?? ''}`);
  const [eight, last] = [await run(['0.8.0', 'edge'], manifest()), await run(['0.28.0', 'edge'], manifest())];
  const expected = [
    ...OLD_NAMES.map((name) => `step 0.9.0/rename-${name}`),
    ...['step 0.28.0/name-the-calendar-s-settings', 'check 0.9.0/no-old-migration-names'],
    'check 0.28.0/no-calendar-connected',
  ];
  assert.deepEqual([eight.code, ids(eight.printed), last], [0, expected, { code: 0, printed: '', said: [] }]);
  assert.deepEqual((await run(['0.4.0', 'edge'], manifest())).said, [
    'upgrade: 0.28.0 needs a copy on 0.4.1 or newer; this one runs 0.4.0: upgrade to 0.4.1 first',
  ]);
});

test('AC3: an edge build that carries no upgrade file asks nothing of the copy', async () => {
  assert.deepEqual(await run(['0.8.0', 'edge'], '{"releases":[]}'), { code: 0, printed: '', said: [] });
});

test('a step comes as seven fields: kind, release and id, runner, what, the check, the action and its verify', async () => {
  const [first] = records((await run(['0.8.0', '0.9.0'], manifest())).printed);
  assert.deepEqual(first, [
    'step',
    '0.9.0/rename-0001_settings',
    'sql',
    'Rename the recorded migration 0001_settings to 20261208143533_settings.',
    "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_settings')",
    "UPDATE schema_migrations SET version = '20261208143533_settings' WHERE version = '0001_settings'",
    "SELECT NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_settings') AND EXISTS " +
      "(SELECT 1 FROM schema_migrations WHERE version = '20261208143533_settings')",
  ]);
});

test('a check after the start always applies, does nothing, and comes as its own verify', async () => {
  const last = records((await run(['0.8.0', '0.9.0'], manifest())).printed).at(-1);
  assert.deepEqual(last, [
    'check',
    '0.9.0/no-old-migration-names',
    'sql',
    'Check that no migration is recorded under an old name.',
    '',
    '',
    "SELECT NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version ~ '^000[0-9]_')",
  ]);
});

test('a copy below the floor is refused with the version to install first', async () => {
  assert.deepEqual(await run(['0.4.0', '0.9.0'], manifest()), {
    code: 1,
    printed: '',
    said: ['upgrade: 0.9.0 needs a copy on 0.4.1 or newer; this one runs 0.4.0: upgrade to 0.4.1 first'],
  });
});

test('a manifest that does not read is refused, and so are wrong arguments', async () => {
  const wrong = await run(['0.8.0', '0.9.0'], '{"releases": [{"version": "0.9.0"}]}');
  assert.deepEqual([wrong.code, wrong.said[0]?.startsWith('upgrade: the manifest does not read: ')], [1, true]);
  assert.deepEqual((await run(['0.8.0', '0.9.0'], 'not json')).code, 1);
  const usage = 'usage: node src/main.ts upgrade-plan <from> <to, or edge> < upgrade-manifest.json';
  assert.deepEqual(
    [await run(['0.8.0'], ''), await run(['0.8.0', '0.9.0', 'x'], '')],
    [
      { code: 2, printed: '', said: [usage] },
      { code: 2, printed: '', said: [usage] },
    ],
  );
});

test('the command is reached through main, reading the manifest given and printing the plan', async () => {
  const printed: string[] = [];
  assert.equal(await main(['upgrade-plan', '0.8.0', '0.9.0'], makeWorld(printed)), 0);
  assert.equal(records(printed.join('')).length, 9);
});
