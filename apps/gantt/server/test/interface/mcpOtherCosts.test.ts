// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The company's other costs over MCP: an agent records, changes, reads, removes and brings back one with its category,
 * by the page's own rules.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { answeredIn, app, appAfter, asked } from '../agent.ts';
import { makeAgentCost } from '../factories.ts';

/** The cost recorded first. */
const FIRST = { cost: 'CO-001' };

/** What a cost is told by here. */
const TOLD = z.object({
  kind: z.string(),
  category: z.string().optional(),
  project: z.string().nullable(),
  billing: z.string(),
});

/** The office rent of the whole company, monthly, as an agent records it. */
const RENT = makeAgentCost({ kind: 'overhead', category: 'rent', title: 'Office rent', vendor: 'Harbor Estates' });

/** What the tool answers of the cost it kept. */
async function kept(...sent: Parameters<typeof asked>) {
  return (await answeredIn(z.object({ cost: TOLD }), ...sent)).cost;
}

test('AC4: an agent records another cost under its category, and reads it back with it', async () => {
  const fetch = await app();
  const recorded = await kept(fetch, 'record_cost', RENT);
  const { costs } = await answeredIn(z.object({ costs: z.array(TOLD) }), fetch, 'read_costs', {});
  const rent = { kind: 'overhead', category: 'rent', project: null, billing: 'month' };
  assert.deepEqual([recorded, costs], [rent, [rent]]);
});

test('AC4: an agent moves another cost to another category and leaves the rest as it was', async () => {
  const fetch = await appAfter('record_cost', RENT);
  const changed = await kept(fetch, 'change_cost', { ...FIRST, category: 'office' });
  assert.deepEqual(changed, { kind: 'overhead', category: 'office', project: null, billing: 'month' });
});

test('AC4: another cost an agent changes in something else stays under its category', async () => {
  const fetch = await appAfter('record_cost', RENT);
  const dearer = await kept(fetch, 'change_cost', { ...FIRST, amount: 45 });
  const same = await kept(fetch, 'change_cost', { ...FIRST, kind: 'overhead', amount: 50 });
  assert.deepEqual([dearer.category, same.category], ['rent', 'rent']);
});

test('AC4: a cost an agent makes a tool has no category any more, and one it makes another cost needs one', async () => {
  const fetch = await appAfter('record_cost', RENT);
  const tool = await kept(fetch, 'change_cost', { ...FIRST, kind: 'tool' });
  const refused = await asked(fetch, 'change_cost', { ...FIRST, kind: 'overhead' });
  const back = await kept(fetch, 'change_cost', { ...FIRST, kind: 'overhead', category: 'bank' });
  assert.deepEqual(
    [tool, refused, back.category],
    [
      { kind: 'tool', project: null, billing: 'month' },
      'say its category, one of: rent, bank, accounting, legal, taxes, office, other',
      'bank',
    ],
  );
});

test('AC4: what the page refuses of a category is refused to an agent too, and nothing is recorded', async () => {
  const fetch = await app();
  const refused = [
    await asked(fetch, 'record_cost', makeAgentCost({ kind: 'overhead' })),
    await asked(fetch, 'record_cost', makeAgentCost({ kind: 'tool', category: 'rent' })),
  ];
  const read = await asked(fetch, 'read_costs', {});
  assert.deepEqual(
    [refused, read],
    [
      [
        'say its category, one of: rent, bank, accounting, legal, taxes, office, other',
        'only a cost of «Other costs» has a category',
      ],
      '{"costs":[]}',
    ],
  );
});

test('AC6: another cost an agent removed is brought back under its category', async () => {
  const fetch = await appAfter('record_cost', RENT);
  await asked(fetch, 'remove_cost', FIRST);
  assert.equal((await kept(fetch, 'restore_cost', FIRST)).category, 'rent');
});
