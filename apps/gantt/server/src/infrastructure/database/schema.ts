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

/** A numeric column: text read, a decimal text or a number written. */
type Numeric = ColumnType<string, string | number, string | number>;

/** A jsonb column: any value read (validated by its reader), JSON text written. */
type Json = ColumnType<unknown, string, string>;

/** A column the database fills unless given. */
type Defaulted<T> = ColumnType<T, T | undefined, T>;

/** The shared settings, one row. */
interface SettingsTable {
  id: number;
  value: Json;
  version: Defaulted<number>;
  updated_at: Defaulted<string>;
}

/** The workspaces: their settings, and their tokens sealed with the copy's key. */
interface WorkspacesTable {
  id: Generated<string>;
  name: string;
  settings: Json;
  secrets: string | null;
  created_at: Defaulted<string>;
  updated_at: string | null;
}

/** The last update the copy started by itself at night, one row. */
interface NightUpdatesTable {
  id: number;
  version: string;
  started_at: string;
  updated_at: Defaulted<string>;
}

/** The agent key's SHA-256, one row. */
interface AgentKeyTable {
  id: number;
  digest: string;
  updated_at: Defaulted<string>;
}

/** An outside AI client that registered itself (#221). */
interface AgentClientsTable {
  id: string;
  name: string;
  redirect_uris: string[];
  created_at: Defaulted<string>;
}

/** What a person allowed a client: its rights on the MCP entry, until revoked. */
interface AgentGrantsTable {
  id: string;
  agent_client_id: string;
  rights: 'read' | 'propose';
  resource: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string | null>;
  revoked_at: Defaulted<string | null>;
  last_used_at: Defaulted<string | null>;
}

/** A one-time code, as its SHA-256; it starts its grant once. */
interface AgentCodesTable {
  id: Generated<string>;
  digest: string;
  agent_client_id: string;
  redirect_uri: string;
  challenge: string;
  resource: string;
  rights: 'read' | 'propose';
  expires_at: string;
  agent_grant_id: Defaulted<string | null>;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string | null>;
}

/** An access or a refresh token of a grant, as its SHA-256. */
interface AgentTokensTable {
  id: Generated<string>;
  digest: string;
  agent_grant_id: string;
  kind: 'access' | 'refresh';
  expires_at: string;
  created_at: Defaulted<string>;
  updated_at: Defaulted<string | null>;
  revoked_at: Defaulted<string | null>;
}

/** The planning rates and when the payments were imported, one row. */
interface FinanceTable {
  id: number;
  reporting: string;
  rates: Json;
  paid_share: Numeric;
  since: string;
}

/** The client payments. */
export interface PaymentsTable {
  id: string;
  project: string | null;
  label: string;
  title: string;
  epic: string | null;
  task: string | null;
  amount: Numeric;
  currency: string;
  due_by_contract: string | null;
  terms_days: number;
  trigger: string;
}

/** The invoices of a payment, in order. */
export interface InvoicesTable {
  payment_id: string;
  position: number;
  number: string;
  day: string;
  amount: Numeric;
}

/** The money received for a payment, in order. */
export interface ReceiptsTable {
  payment_id: string;
  position: number;
  day: string;
  amount: Numeric;
  invoice: string | null;
  rate: Numeric | null;
  rate_source: string | null;
  rate_asked: boolean;
}

/** A change to a payment or a procurement: who, when, what and why. */
interface LogColumns {
  id: Generated<string>;
  at: string;
  by_person: string;
  action: string;
  summary: string;
  comment: string;
}

/** The changes to the payments. */
interface PaymentLogTable extends LogColumns {
  payment_id: string;
  /** On a receipt.delete step, the receipt it removed as JSON; null on every other step. */
  removed: ColumnType<unknown, string | null | undefined, string | null>;
}

/** The changes to the procurements, deleted ones included. */
interface CostLogTable extends LogColumns {
  cost_id: string;
}

/** The copy's mark, one row at most: it has had a workspace since then; kept when the workspace is deleted. */
interface CopyMarksTable {
  id: Defaulted<number>;
  first_workspace_at: Defaulted<string>;
}

/** The NBU's rates once fetched. */
interface NbuRatesTable {
  day: string;
  currency: string;
  uah_per_unit: Numeric;
  fetched_at: Defaulted<string>;
}

/** Procurements and referral fees. */
export interface CostsTable {
  id: string;
  kind: string;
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

/** The agents' tables: the copy's key, the clients, their grants, codes and tokens. */
interface AgentTables {
  agent_key: AgentKeyTable;
  agent_clients: AgentClientsTable;
  agent_grants: AgentGrantsTable;
  agent_codes: AgentCodesTable;
  agent_tokens: AgentTokensTable;
}

/** Every table: the workspace and the copy's mark, the shared settings, the rates, the updates, money and agents. */
export interface Database extends PaymentTables, CostTables, AgentTables {
  settings: SettingsTable;
  workspaces: WorkspacesTable;
  copy_marks: CopyMarksTable;
  night_updates: NightUpdatesTable;
  nbu_rates: NbuRatesTable;
  schema_migrations: SchemaMigrationsTable;
}
