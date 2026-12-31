// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Payments and procurements are listed by their day, those of one day by their ids, and those with no day last. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { HeldRecords } from '../../src/infrastructure/database/heldRecords.ts';
import { OwnerStore } from '../../src/infrastructure/database/ownerStore.ts';
import { scopeFor, type Db } from '../../src/infrastructure/database/queries.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

/** A record with a day, or with none. */
interface Dated {
  readonly id: string;
  readonly day: string | null;
}

/** What the database keeps, in the order it was written. */
const KEPT: readonly Dated[] = [
  { id: 'PL-1', day: null },
  { id: 'PL-4', day: '2026-12-10' },
  { id: 'PL-3', day: '2026-12-10' },
  { id: 'PL-2', day: '2026-12-01' },
];

/** A store of these records. */
class DatedStore extends OwnerStore<Dated> {
  protected readonly owner = { key: 'payment', noun: 'payment', actions: ['payment.add'] } as const;
  protected readonly held = new HeldRecords<Dated>({ own: 'payments', owned: [] });

  /** The records with these ids, as kept. */
  protected read(_db: Db, ids: readonly string[]): Promise<Dated[]> {
    return Promise.resolve(KEPT.filter(({ id }) => ids.includes(id)));
  }

  /** The record's own day. */
  protected dayOf({ day }: Dated): string | null {
    return day;
  }
}

test('payments are listed by day, those of one day by id, and one with no day last', async () => {
  const { db } = scriptedDatabase(() => KEPT.map(({ id }) => ({ id, version: `first of ${id}` })));
  const listed = await new DatedStore(db, scopeFor('workspace-1')).all();
  assert.deepEqual(
    listed.map(({ id }) => id),
    ['PL-2', 'PL-3', 'PL-4', 'PL-1'],
  );
});
