// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of the Gantt's own database, as the migrations make them, typed for Kysely.
 *
 * @remarks
 * PostgreSQL's numeric comes as text and is read into Money or a number where it is used; a date comes as
 * `YYYY-MM-DD` and a timestamp as `YYYY-MM-DD HH:MM:SS` text (`connect` sets those parsers), so no value passes
 * through a JavaScript Date and its time zone. jsonb comes parsed and is validated where it is read.
 */
import type { ColumnType, Generated } from 'kysely';
import type { AgentTables } from './agentTables.ts';
import type { PlanTables } from './decisionTables.ts';
import type { InvitationTables, LogColumns, SignInTables, TrackerTables, UpdateTables } from './updateTables.ts';

/** A numeric column: text read, a decimal text or a number written. */
type Numeric = ColumnType<string, string | number, string | number>;

/** A jsonb column: any value read (validated by its reader), JSON text written. */
type Json = ColumnType<unknown, string, string>;

/** A column the database fills unless given. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;

/** The shared settings, one row. */
interface SettingsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: number;
  value: Json;
  version: Defaulted<number>;
  updated_at: Defaulted<string>;
}

/** The workspaces: their settings, and their tokens sealed with the copy's key. */
interface WorkspacesTable {
  id: Generated<string>;
  name: string;
  address: string;
  settings: Json;
  secrets: string | null;
  created_at: Defaulted<string>;
  updated_at: string | null;
}

/** One change to a workspace's settings: who made it, what it changed and why; never changed after. */
interface WorkspaceLogTable {
  id: Generated<string>;
  workspace_id: string;
  by_person: string;
  action: 'workspace.edit';
  summary: string;
  comment: Defaulted<string>;
  created_at: Defaulted<string>;
}

/** The planning rates, whose each taken from a source is, and since when there are payments, one row. */
interface FinanceTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: number;
  reporting: string;
  rates: Json;
  /** Whose the rates taken from a source are, by currency; one a file gave has no entry. */
  rate_sources: Json;
  paid_share: Numeric;
  /** Null while no payment was imported or added: the row then keeps the rates of other records alone. */
  since: string | null;
}

/** The client payments. */
export interface PaymentsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: string;
  project: string | null;
  label: string;
  title: string;
  epic: string | null;
  task: string | null;
  /** Null while nobody knows it: `amount_why` then says why, and `awaited_since` since when the client works it out. */
  amount: ColumnType<string | null, string | number | null, string | number | null>;
  currency: string;
  amount_why: string | null;
  awaited_since: string | null;
  due_by_contract: string | null;
  terms_days: number;
  trigger: string;
  /** What the payment in question depends on, who said so and when; all null while nobody doubts that it comes. */
  question_on: string | null;
  question_by: string | null;
  question_at: string | null;
  /** How the payment was taken out, why, by whom and when; all null for one that stands. */
  out_kind: string | null;
  out_comment: string | null;
  out_by: string | null;
  out_at: string | null;
}

/** The invoices of a payment, in order. */
export interface InvoicesTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  payment_id: string;
  position: number;
  number: string;
  day: string;
  amount: Numeric;
}

/** The money received for a payment, in order. */
export interface ReceiptsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  payment_id: string;
  position: number;
  day: string;
  amount: Numeric;
  invoice: string | null;
  rate: Numeric | null;
  rate_source: string | null;
  rate_asked: boolean;
}

/** The changes to the payments. */
interface PaymentLogTable extends LogColumns {
  payment_id: string;
  /** On a step that deleted or changed one receipt, the receipt as it was, as JSON; null on every other step. */
  removed: ColumnType<unknown, string | null | undefined, never>;
  /** On a step that added, restored or changed one receipt, the receipt as it became, as JSON; null on every other step. */
  added: ColumnType<unknown, string | null | undefined, never>;
  /** What a step changed of the payment itself, as it was before, as JSON; null on every other step. */
  terms_before: ColumnType<unknown, string | null | undefined, never>;
}

/** The changes to the procurements, deleted ones included. */
interface CostLogTable extends LogColumns {
  cost_id: string;
}

/**
 * The copy's mark, one row at most: it has had a workspace since then, and which one is its first (null once that one
 * is deleted); kept when a workspace is deleted.
 *
 * @remarks
 * `backed_up_at` is when all of the copy's data was last saved to a file of its owner's; null: never.
 */
interface CopyMarksTable {
  id: Defaulted<number>;
  first_workspace_at: Defaulted<string>;
  first_workspace_id: string | null;
  backed_up_at: string | null;
}

/** A name the copy was entered by on its own machine, and the address it is known by (#379). */
interface EnteredNamesTable {
  id: Defaulted<string>;
  name_key: string;
  name: string;
  email: string;
  created_at: Defaulted<string>;
}

/** The NBU's rates once fetched. */
interface NbuRatesTable {
  day: string;
  currency: string;
  uah_per_unit: Numeric;
  fetched_at: Defaulted<string>;
}

/** Procurements, referral fees and the company's other costs. */
export interface CostsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  id: string;
  kind: string;
  /** What another cost of the company (`overhead`) is for; null for every other kind. */
  category: string | null;
  title: string;
  vendor: string;
  project: string | null;
  amount: Numeric;
  currency: string;
  billing: string;
  from_day: string;
  to_day: string | null;
  seats: number | null;
  owner: string | null;
  note: string;
  rate: Numeric | null;
  rate_source: string | null;
  /** Deleted: kept with its id, payments and log so «Undo» can bring it back; never shown. */
  deleted: Defaulted<boolean>;
}

/** The client payments a referral fee was paid for, in order. */
export interface CostPaymentsTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  cost_id: string;
  position: number;
  payment_id: string;
}

/** The migrations applied. */
interface SchemaMigrationsTable {
  version: string;
  applied_at: Defaulted<string>;
}

/** The tables of the payments: the planning rates, the payments and what each holds. */
interface PaymentTables {
  finance: FinanceTable;
  payments: PaymentsTable;
  invoices: InvoicesTable;
  receipts: ReceiptsTable;
  payment_log: PaymentLogTable;
}

/** The tables of the procurements: each, the client payments a fee was paid for, and the log. */
interface CostTables {
  costs: CostsTable;
  cost_payments: CostPaymentsTable;
  cost_log: CostLogTable;
}

/** Every table: the workspace and the copy's mark, the shared settings, rates, updates, sign-in, money and agents. */
export interface Database
  extends
    PaymentTables,
    CostTables,
    PlanTables,
    AgentTables,
    TrackerTables,
    UpdateTables,
    SignInTables,
    InvitationTables {
  settings: SettingsTable;
  workspaces: WorkspacesTable;
  workspace_log: WorkspaceLogTable;
  copy_marks: CopyMarksTable;
  entered_names: EnteredNamesTable;
  nbu_rates: NbuRatesTable;
  schema_migrations: SchemaMigrationsTable;
}
