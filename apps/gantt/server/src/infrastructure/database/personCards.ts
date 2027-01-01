// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The cards of a workspace's people, in the database: one row each as it stands now, and one row a change of it. */
import { AGREEMENT_FIELDS } from '@vikha/domain';
import { sql, type Insertable, type RawBuilder, type Selectable, type SqlBool } from 'kysely';
import { z } from 'zod';
import type { CardsStore, Opened } from '../../application/ports.ts';
import { unchangedSince } from '../../domain/conflict.ts';
import type { CardStep, ChangedCard, KeptCard } from '../../domain/keepingCards.ts';
import { heldForSave, WorkspaceStore, type In } from './queries.ts';
import { authoredOf, authoredRow, linesBy } from './rows.ts';
import type { Database } from './schema.ts';
import { changingKept } from './workspaceRow.ts';

/** The working weeks as a card keeps them. */
const WEEKS = z.array(z.object({ from: z.iso.date(), hours: z.array(z.number()) }));

/** The countries as a card keeps them. */
const COUNTRIES = z.array(z.object({ from: z.iso.date(), country: z.string().nullable() }));

/** The days of leave a year as a line of the history keeps them. */
const LEAVE = z.object({ days: z.number() });

/** What the fields a change gave new values were before: a text each, no day, no leave, the weeks, the countries or the leave. */
const BEFORE = z.partialRecord(
  z.enum(['role', 'email', 'chat', 'tz', 'weeks', 'countries', 'leave', ...AGREEMENT_FIELDS]),
  z.union([z.string().nullable(), WEEKS, COUNTRIES, LEAVE]),
);

/** A row of a card's history. */
type LogRow = Pick<
  Selectable<Database['person_card_log']>,
  'at' | 'by_person' | 'agent' | 'action' | 'summary' | 'comment' | 'fields_before'
>;

/** A line of a card's history as its row holds it. */
function stepOf(row: LogRow): CardStep {
  const before = z.custom<CardStep['before']>((kept) => BEFORE.safeParse(kept).success).parse(row.fields_before);
  return { ...authoredOf(row, ['person.edit']), before };
}

/** A card as its row holds it, with its history. */
function cardOf(row: Selectable<Database['person_cards']>, log: readonly CardStep[]): KeptCard {
  const { person, role, email, chat, time_zone: tz, contract, terms } = row;
  const days = { contractFrom: row.contract_from, contractTo: row.contract_to };
  const set = { weeks: WEEKS.parse(row.weeks), countries: COUNTRIES.parse(row.countries) };
  const leave = row.leave_days === null ? null : { days: Number(row.leave_days) };
  return { person, role, email, chat, tz, contract, ...days, terms, ...set, leave, log };
}

/** The columns of a card as a change leaves it. */
function cardRow({ card }: ChangedCard): Omit<Insertable<Database['person_cards']>, 'workspace_id' | 'person'> {
  const { role, email, chat, tz, contract, contractFrom, contractTo, terms } = card;
  const days = { contract_from: contractFrom, contract_to: contractTo };
  const set = { weeks: JSON.stringify(card.weeks), countries: JSON.stringify(card.countries) };
  return { role, email, chat, time_zone: tz, contract, ...days, terms, ...set, leave_days: card.leave?.days ?? null };
}

/** The histories of the workspace's cards whose person is asked for, each in order, by the person. */
async function logs({ db, scope }: In, asked: RawBuilder<SqlBool>): Promise<ReadonlyMap<string, readonly CardStep[]>> {
  const all = db.selectFrom('person_card_log').where('workspace_id', '=', scope);
  const lines = all
    .where(asked)
    .select(['person', 'at', 'by_person', 'agent', 'action', 'summary', 'comment', 'fields_before']);
  const rows = await lines.orderBy('person').orderBy('position').execute();
  return linesBy(rows, (row) => row.person, stepOf);
}

/**
 * The workspace's cards (this person's alone when one is given), by the person, each with its history, which is read
 * first (`ownersWithLog`).
 */
async function cards(at: In, person: string | null = null): Promise<KeptCard[]> {
  const asked = person === null ? sql<SqlBool>`true` : sql<SqlBool>`person = ${person}`;
  const all = at.db.selectFrom('person_cards').where('workspace_id', '=', at.scope);
  const byPerson = await logs(at, asked);
  const kept = await all.where(asked).selectAll().orderBy('person').execute();
  return kept.map((row) => cardOf(row, byPerson.get(row.person) ?? []));
}

/**
 * This person's card as the window had it, null while they have none, held until the transaction ends.
 *
 * @throws ConflictError when its history grew since it was opened.
 */
async function heldInTurn(at: In, { id, seen }: Opened): Promise<KeptCard | null> {
  await heldForSave(at, 'person_cards', { id });
  const held = (await cards(at, id))[0] ?? null;
  unchangedSince(held?.log ?? [], seen, 'card');
  return held;
}

/** Write the card changed, and the line at the end of its history. */
async function write({ db, scope }: In, person: string, { changed, position }: Written): Promise<void> {
  const row = cardRow(changed);
  const place = { workspace_id: scope, person };
  await db
    .insertInto('person_cards')
    .values({ ...row, ...place })
    .onConflict((on) => on.columns(['workspace_id', 'person']).doUpdateSet({ ...row, updated_at: sql<string>`now()` }))
    .execute();
  const { before, ...entry } = changed.step;
  await db
    .insertInto('person_card_log')
    .values({ ...authoredRow(entry), ...place, position, fields_before: JSON.stringify(before) })
    .execute();
}

/** A card as changed, and the place of the change in its history. */
interface Written {
  readonly changed: ChangedCard;
  readonly position: number;
}

/** The cards of one workspace. */
export class DbCards extends WorkspaceStore implements CardsStore {
  /** Every one, by the person. */
  all(): Promise<readonly KeptCard[]> {
    return cards(this.in());
  }

  /**
   * Keep the person's card as `change` makes it of the one kept now, with the line at the end of its history.
   *
   * @throws ConflictError when its history grew since it was opened; RefusedError in a copy that holds no workspace.
   */
  change(opened: Opened, change: (held: KeptCard | null) => ChangedCard): Promise<KeptCard> {
    return changingKept(this.in(), async (trx) => {
      const held = await heldInTurn(this.in(trx), opened);
      const log = held?.log ?? [];
      const changed = change(held);
      await write(this.in(trx), opened.id, { changed, position: log.length });
      return { ...changed.card, person: opened.id, log: [...log, changed.step] };
    });
  }
}
