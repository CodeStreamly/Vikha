// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a copy in memory keeps of its workspaces besides their settings: the payments, the procurements, what was decided
 * about the problems, the time off, the people's cards, the notes on them, what people chose to be known by, the projects,
 * the tasks' statuses and types and the tasks kept in Vikha; and the example's part of it deleted.
 */
import type { PeopleStores } from '../src/application/peoplePorts.ts';
import type { ExampleRows } from '../src/application/workspacePorts.ts';
import { MemoryCards, MemoryNotes } from './cards.ts';
import { MemoryDecisions } from './decisions.ts';
import { MemoryProfiles } from './profiles.ts';
import { MemoryProjects } from './projects.ts';
import { MemoryCosts, MemoryPayments } from './support.ts';
import { MemoryTimeOff } from './timeOff.ts';
import { MemoryTasks } from './memoryTasks.ts';
import { MemoryWork } from './memoryWork.ts';
import { withoutExample } from '../src/domain/changingWork.ts';
import { withoutExampleRanks } from '../src/domain/examplePriorities.ts';
import { withoutPayments } from '../src/domain/planningRates.ts';

/** The people's part of the records: their time off, their cards and the notes on them. */
interface MemoryPeople extends PeopleStores {
  readonly timeOff: MemoryTimeOff;
  readonly cards: MemoryCards;
  readonly notes: MemoryNotes;
}

/** The records of every workspace of a copy in memory. */
export interface MemoryRecords extends MemoryPeople {
  readonly payments: MemoryPayments;
  readonly costs: MemoryCosts;
  readonly decisions: MemoryDecisions;
  readonly profiles: MemoryProfiles;
  readonly projects: MemoryProjects;
  readonly work: MemoryWork;
  readonly ownTasks: MemoryTasks;
}

/** The people's part with nothing kept yet. */
function makePeople(): MemoryPeople {
  return { timeOff: new MemoryTimeOff(), cards: new MemoryCards(), notes: new MemoryNotes() };
}

/** The records of a copy that keeps nothing yet. */
export function makeRecords(): MemoryRecords {
  const [projects, work] = [new MemoryProjects(), new MemoryWork()];
  return {
    ...makePeople(),
    payments: new MemoryPayments(),
    costs: new MemoryCosts(),
    decisions: new MemoryDecisions(),
    profiles: new MemoryProfiles(),
    ...{ projects, work, ownTasks: new MemoryTasks(work, projects) },
  };
}

/** Delete the example's records from memory, as the database does (`exampleRows.ts`). */
export function deleteExample(records: MemoryRecords, gone: ExampleRows): void {
  const { payments, costs, decisions, timeOff, cards, profiles, projects, work, ownTasks } = records;
  const { by, reason } = gone.recorded;
  work.lists = { ...work.lists, ...withoutExample(work.lists, [...work.example]) };
  decisions.told = decisions.told.filter(
    ({ entry }) => entry.by !== by || !new RegExp(reason, 'u').test(entry.comment),
  );
  const added = [...costs.logs].filter(([, log]) => log[0]?.by === by && new RegExp(reason, 'u').test(log[0].comment));
  for (const [id] of added) for (const kept of [costs.stored, costs.gone, costs.logs]) kept.delete(id);
  for (const { kept } of [timeOff, cards]) {
    for (const [id, { log }] of kept) if (new RegExp(reason, 'u').test(log[0]?.comment ?? '')) kept.delete(id);
  }
  const own = new Set(projects.known.map(({ id }) => id));
  projects.known = projects.known.filter(
    ({ log = [] }) => !log.some((one) => one.action === 'project.add' && new RegExp(reason, 'u').test(one.comment)),
  );
  for (const { id } of projects.known) own.delete(id);
  for (const [key, { task }] of ownTasks.kept) {
    if (!own.has(task.draft.project ?? '')) continue;
    ownTasks.kept.delete(key);
    ownTasks.links.drop(key);
  }
  const held = { ...work.lists, choices: new Map([...work.lists.choices].filter(([id]) => !own.has(id))) };
  work.lists = { ...held, ...withoutExampleRanks({ work: held, tasks: work.ranked.tasks() }, [...work.example]) };
  const entered = [...payments.stored.values()].filter(({ log }) =>
    log.some((one) => one.action === 'payment.add' && one.by === by && new RegExp(reason, 'u').test(one.comment)),
  );
  for (const id of [...gone.payments, ...entered.map((payment) => payment.id)]) payments.stored.delete(id);
  for (const email of gone.members) profiles.kept.delete(email);
  const used = new Set([...costs.stored.values(), ...costs.gone.values()].map(({ amount }) => amount.currency));
  if (payments.stored.size === 0) payments.fin = payments.fin && withoutPayments(payments.fin, used);
}
