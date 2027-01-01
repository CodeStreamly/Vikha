// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom GanttApp's forms offer of the people of a plan: nobody the plan knows by name alone, as a save for them is
 * refused by the server.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepare } from '../../../src/domain/plan.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { plan } from '../../fixtures.ts';

const { GanttTeam } = await openDesignSystem();

/** A person of 40 hours a week, by their id and name. */
const makePerson = (id: string, name: string) => ({ id, name, short: name.slice(0, 1), norm: 40 });

void test('a person the plan knows by name alone is offered only where a field holds them already', () => {
  const people = [makePerson('dana', 'Dana'), { ...makePerson('nadia', 'Nadia'), nameOnly: true as const }];
  const drawn = prepare({ ...plan(), people });
  const offered = (held: string | null): string[] => GanttTeam.offered(drawn, held).map(({ name }) => name);
  assert.deepEqual([offered(null), offered('nadia')], [['Dana'], ['Dana', 'Nadia']]);
});
