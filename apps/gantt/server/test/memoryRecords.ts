// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a copy in memory keeps of its workspaces besides their settings: the payments, the procurements, what was decided
 * about the problems, the time off, the people's cards, the notes on them and what people chose to be known by; and the example's part of it deleted.
 */
import type { ExampleRows } from '../src/application/workspacePorts.ts';
import { MemoryCards, MemoryNotes } from './cards.ts';
import { MemoryDecisions } from './decisions.ts';
import { MemoryProfiles } from './profiles.ts';
import { MemoryCosts, MemoryPayments } from './support.ts';
import { MemoryTimeOff } from './timeOff.ts';

/** The records of every workspace of a copy in memory. */
export interface MemoryRecords {
  readonly payments: MemoryPayments;
  readonly costs: MemoryCosts;
  readonly decisions: MemoryDecisions;
  readonly timeOff: MemoryTimeOff;
  readonly cards: MemoryCards;
  readonly notes: MemoryNotes;
  readonly profiles: MemoryProfiles;
}

/** The records of a copy that keeps nothing yet. */
export function makeRecords(): MemoryRecords {
  return {
    payments: new MemoryPayments(),
    costs: new MemoryCosts(),
    decisions: new MemoryDecisions(),
    timeOff: new MemoryTimeOff(),
    cards: new MemoryCards(),
    notes: new MemoryNotes(),
    profiles: new MemoryProfiles(),
  };
}

/** Delete the example's records from memory, as the database does (`exampleRows.ts`). */
export function deleteExample(records: MemoryRecords, gone: ExampleRows): void {
  const { payments, costs, decisions, timeOff, cards, profiles } = records;
  const { by, reason } = gone.recorded;
  decisions.told = decisions.told.filter(
    ({ entry }) => entry.by !== by || !new RegExp(reason, 'u').test(entry.comment),
  );
  const added = [...costs.logs].filter(([, log]) => log[0]?.by === by && new RegExp(reason, 'u').test(log[0].comment));
  for (const [id] of added) for (const kept of [costs.stored, costs.gone, costs.logs]) kept.delete(id);
  for (const { kept } of [timeOff, cards]) {
    for (const [id, { log }] of kept) if (new RegExp(reason, 'u').test(log[0]?.comment ?? '')) kept.delete(id);
  }
  for (const id of gone.payments) payments.stored.delete(id);
  for (const email of gone.members) profiles.kept.delete(email);
  if (payments.stored.size === 0) payments.fin = null;
}
