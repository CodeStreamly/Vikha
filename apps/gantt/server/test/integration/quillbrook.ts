// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A second workspace, Quillbrook Studio, planted beside a copy's own in one database: rows in every workspace table,
 * under the same text ids as the copy's (the first payment, the first procurement), with values that appear nowhere in the copy's.
 *
 * @remarks
 * Planted through the stores made with its id, but for its workspace row, which no store adds beside a copy's first;
 * it is made a day after the copy's, so the copy still serves its own. Its client's tokens are issued for the copy's
 * MCP entry as the tests reach it, so a refusal there is the workspace's, not the resource's.
 */
import { moneyOf, workspaceMember, type CostAction, type ProjectAction } from '@vikha/domain';
import { sql, type Kysely, type RawBuilder } from 'kysely';
import { AgentAccess } from '../../src/application/access.ts';
import { TokenService } from '../../src/application/tokens.ts';
import { workChanged } from '../../src/domain/changingWork.ts';
import type { RawPaymentsDoc } from '../../src/domain/raw.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbDecisions } from '../../src/infrastructure/database/decisions.ts';
import { DbInvitations } from '../../src/infrastructure/database/invitations.ts';
import { DbMembers } from '../../src/infrastructure/database/members.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { DbNotes } from '../../src/infrastructure/database/personNotes.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbProfiles } from '../../src/infrastructure/database/profiles.ts';
import { DbProjectRankings } from '../../src/infrastructure/database/projectRankings.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor, type Scope } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbAgentConnections } from '../../src/infrastructure/database/agentConnections.ts';
import { workspaceStores } from '../../src/infrastructure/database/stores.ts';
import { DbTakenEvents } from '../../src/infrastructure/database/takenEvents.ts';
import { DbTaskCopies } from '../../src/infrastructure/database/taskCopies.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { startWork } from '../../src/infrastructure/database/startingWork.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { DbVisits } from '../../src/infrastructure/database/visits.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { NodeSecrets, SystemMoment } from '../../src/infrastructure/secrets.ts';
import { keyDigest } from '../../src/interface/agentKey.ts';
import {
  makeAuthorizationAsk,
  makeEmail,
  makeGrantPerson,
  makeLogEntry,
  makeReceipt,
  makeRegistration,
  makeStoredFee,
  makeTokenAsk,
} from '../factories.ts';
import { seatOf } from '../memoryMembers.ts';
import { makePull } from '../memoryTaskCopies.ts';
import { makeCardFields, makeCardStep } from '../cards.ts';
import { makeDecisionChange, makeDismissed } from '../decisions.ts';
import { makeKnown } from '../projects.ts';
import { importedDoc, paymentsDoc, rawItems } from '../support.ts';
import { readAt } from '../calendars.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { makeMoving, makeStatusAdded, makeTypeAdded } from '../work.ts';
import { makeWorkspaceChanging, makeKey, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';
import { quillbrookPriorities, quillbrookTasks } from './crossedTasks.ts';
import { TRACKED } from './trackedWorkspaces.ts';
import { PAIR } from './agentGrants.ts';
import { makeRoleChange } from '../changingRoles.ts';
import { DbRoles } from '../../src/infrastructure/database/keptRoles.ts';
import assert from 'node:assert/strict';

/** The copy's MCP entry as the tests reach it. */
const COPY_ENTRY = 'http://127.0.0.1/mcp';

/** What only Quillbrook holds, in lower case: an answer to the copy's person that holds any of it leaked. */
export const QUILLBROOK_MARKS = ['quillbrook', '424242', '515151', '717171'] as const;

/** Quillbrook's own agent key. */
const QUILLBROOK_KEY = 'quillbrook-key';

/** The id of the role only Quillbrook keeps. */
export const QUILLBROOK_ROLE = 'R-1';

/** Quillbrook as planted: its id, its agent key, its client's id and grant, and the id of the link between its tasks. */
export interface Planted {
  readonly id: string;
  readonly key: string;
  readonly client: string;
  readonly grant: string;
  readonly link: string;
}

/** The fixtures' payments file as Quillbrook's: each payment its client's, its title and 424,242 of its currency. */
function makeQuillbrookDoc(): RawPaymentsDoc {
  const doc = paymentsDoc();
  const payments = (doc.payments ?? []).map((payment) => ({
    ...payment,
    ...{ client: 'Quillbrook', what: 'Quillbrook launch', amount: 424242 },
  }));
  return { ...doc, payments };
}

/** Quillbrook's workspace row, made a day after the copy's, and the change that gave it its address, in its history; its id. */
async function quillbrookRow(db: Kysely<Database>): Promise<string> {
  const settings = JSON.stringify(makeWorkspaceSettings());
  const { rows } = await sql<{ id: string }>`INSERT INTO workspaces (name, address, settings, created_at)
    VALUES ('Quillbrook Studio', 'quillbrook-studio', ${settings}::jsonb, now() + interval '1 day') RETURNING id::text`.execute(
    db,
  );
  const id = rows[0]?.id ?? '';
  const named = { name: 'Quillbrook Studio', address: 'quillbrook', settings: makeWorkspaceSettings() };
  const entry = { by: makeEmail('zora'), comment: '', summary: 'Quillbrook moved' };
  const secrets = makeWorkspaceSecrets({ trackerToken: '' });
  await new DbWorkspaces(db, new Sealer(makeKey())).change(id, makeWorkspaceChanging({ ...named, secrets }, entry));
  return id;
}

/** Quillbrook's payments with their invoices, a receipt and its log, its planning rates, and a fee on the first payment. */
async function quillbrookMoney(db: Kysely<Database>, scope: Scope): Promise<void> {
  const payments = new DbPayments(db, scope);
  await payments.load(importedDoc(makeQuillbrookDoc()), '2026-12-01T10:00');
  const received = [makeReceipt({ amount: moneyOf(515151, 'EUR') })];
  const step = makeLogEntry('receipt.add', { summary: 'Quillbrook received', comment: 'quillbrook bank' });
  await payments.keepReceipts({ id: 'PL-1', seen: 0 }, received, step);
  const fee = makeStoredFee({ vendor: 'Quillbrook Vendors', note: 'Quillbrook note', amount: moneyOf(717171, 'EUR') });
  await new DbCosts(db, scope).keep(
    fee,
    makeLogEntry<CostAction>('cost.add', { summary: 'Quillbrook fee', comment: 'quillbrook order' }),
    0,
  );
}

/** Quillbrook's project under the id of the copy's own, renamed in Vikha with its line in the history. */
async function quillbrookProject(db: Kysely<Database>, scope: Scope): Promise<void> {
  const before = { name: 'Quillbrook Draft', code: null, formerNames: [] };
  const step = {
    ...makeLogEntry<ProjectAction>('project.edit', { summary: 'Quillbrook renamed', comment: 'quillbrook naming' }),
    before,
  };
  const change = { project: makeKnown({ name: 'Quillbrook Site', code: 'QUILLBROOK' }), step };
  await new DbProjects(db, scope).change({ id: 'acmewebsite', seen: 0 }, () => change);
}

/** The leave Quillbrook's person under the id of the copy's Dana asked for, an event of its calendar beside it. */
async function quillbrookLeave(db: Kysely<Database>, scope: Scope): Promise<void> {
  const change = makeTimeOffChange('timeOff.ask', { comment: 'quillbrook reason', summary: 'Quillbrook asked' });
  const step = { ...change, at: '2026-12-03T14:05' };
  const { id } = await new DbTimeOff(db, scope).add({ off: makeKeptTimeOff({ note: 'Quillbrook trip' }), step });
  const taken = [{ event: 'event-1', person: 'dev-1', off: id }];
  await new DbTakenEvents(db, scope).take('quillbrook-calendar', taken, readAt());
}

/** The card of Quillbrook's person under the id of the copy's Dana, and a note on them by the address Acme's Dana has. */
async function quillbrookCard(db: Kysely<Database>, scope: Scope): Promise<void> {
  const step = makeCardStep({ comment: 'quillbrook reason', summary: 'Quillbrook changed' });
  const card = { ...makeCardFields({ terms: 'Quillbrook terms' }), role: 'Quillbrook lead' };
  await new DbCards(db, scope).change({ id: 'dev-1', seen: 0 }, () => ({ card, step }));
  await new DbNotes(db, scope).keep(makeEmail(), 'dev-1', { text: 'Quillbrook note', at: '2026-12-03T14:05' });
}

/** The task pulled for Quillbrook from a site it has let go since, so that its plan shows none. */
async function quillbrookPull(db: Kysely<Database>, scope: Scope): Promise<void> {
  const [raw] = rawItems();
  const state = JSON.stringify({ schema: 3, projects: { site: 'https://quillbrook.example', names: {} } });
  const bodyOf = (key: string): string => JSON.stringify({ ...raw, key });
  await new DbTaskCopies(db, scope).keep(makePull(['QUILL-1'], { readFor: TRACKED, state, bodyOf }));
  await new DbProjectRankings(db, scope, 'quillbrook-page').keep({ 'Quillbrook site': 7 }, 1);
}

/** What Quillbrook decided about the problems, under the ids of the copy's own project and task. */
async function quillbrookDecisions(db: Kysely<Database>, scope: Scope): Promise<void> {
  const store = new DbDecisions(db, scope);
  const change = makeDecisionChange('check.off' as const, {
    comment: 'quillbrook reason',
    summary: 'Quillbrook decided',
  });
  const entry = { ...change, at: '2026-12-03T14:05' };
  const { id, rule, facts } = makeDismissed();
  await store.keepCheck({ rule: 'overdue', project: 'acmewebsite', entry });
  const problem = { id, rule, facts, project: 'acmewebsite' };
  await store.keepProblem({ ...problem, entry: { ...entry, action: 'problem.dismiss' } });
  await store.keepMark({ item: 'AC-1', mark: 'shared', isOn: true, entry: { ...entry, action: 'item.mark' } });
}

/** Quillbrook's tasks' statuses and types: those it started with, a status and a type of its own, through two of them. */
async function quillbrookWork(db: Kysely<Database>, scope: Scope): Promise<void> {
  await startWork({ db, scope });
  const [store, why] = [
    new DbWork(db, scope),
    { by: makeEmail('zora'), comment: 'quillbrook reason', moving: makeMoving() },
  ];
  const status = makeStatusAdded({ name: 'Quillbrook check' });
  const type = makeTypeAdded({ name: 'Quillbrook piece', statuses: ['todo', 'done'] });
  await store.change((held, id) => workChanged(held, status, id), why);
  await store.change((held, id) => workChanged(held, type, id), why);
}

/** Quillbrook's settings, agent key and a client it allowed, with a code exchanged for tokens on the copy's entry. */
async function quillbrookAgents(db: Kysely<Database>, id: string): Promise<Omit<Planted, 'id' | 'link'>> {
  const stores = workspaceStores(db, scopeFor(id));
  await stores.settings.keep('{"motto": "Quillbrook motto"}', null);
  const line = { by: makeEmail('zora'), comment: '', summary: 'Quillbrook key issued' };
  await stores.agentKeys.add(keyDigest(QUILLBROOK_KEY), { by: 'Zora Quillbrook', line });
  const whole = new DbAgentConnections(db);
  const parts = { store: stores.access, whole, secrets: new NodeSecrets(), moment: new SystemMoment() };
  const access = new AgentAccess(parts);
  const client = (await access.register(makeRegistration({ name: 'Quillbrook Agent' }))).id;
  const ask = makeAuthorizationAsk({ clientId: client, challenge: PAIR.challenge, resource: COPY_ENTRY });
  const person = makeGrantPerson({ name: 'Zora Quillbrook' });
  const redirect = await access.allow(await access.check(ask, COPY_ENTRY), [
    { workspace: id, rights: 'propose', person },
  ]);
  const code = new URL(redirect).searchParams.get('code') ?? '';
  const exchange = makeTokenAsk({ clientId: client, code, verifier: PAIR.verifier, resource: COPY_ENTRY });
  await new TokenService(parts).exchange(exchange);
  const grant = (await stores.access.connections())[0]?.grant ?? '';
  return { key: QUILLBROOK_KEY, client, grant };
}

/** Lee invited into Quillbrook as finance, by the address Acme invites him by. */
async function quillbrookInvitation(db: Kysely<Database>, id: string): Promise<void> {
  const member = workspaceMember({ email: makeEmail('lee'), person: null, role: 'finance', state: 'invited' });
  const change = seatOf({ member, by: makeEmail('zora'), note: 'Quillbrook hire' });
  const names = { name: 'Lee Quillbrook', byName: 'Zora Quillbrook' };
  const sent = { ...names, digest: keyDigest('quillbrook-invitation'), expiresAt: 4_000_000_000, change };
  await new DbInvitations(db).send(id, sent);
}

/** What plants Quillbrook's own rows, in this order. */
const PLANTING = [
  ...[quillbrookMoney, quillbrookProject, quillbrookDecisions],
  ...[quillbrookLeave, quillbrookCard, quillbrookPull, quillbrookWork, quillbrookTasks, quillbrookPriorities],
];

/** Plant Quillbrook beside the copy's workspace: a row in every workspace table, under the copy's ids. */
export async function plantQuillbrook(db: Kysely<Database>): Promise<Planted> {
  const id = await quillbrookRow(db);
  const scope = scopeFor(id);
  for (const plant of PLANTING) await plant(db, scope);
  const agents = await quillbrookAgents(db, id);
  const member = workspaceMember({ email: makeEmail('omar'), person: 'quillbrook-1', role: 'manager' });
  await new DbMembers(db, assert.fail).change(id, seatOf({ member, by: makeEmail('zora'), note: 'Quillbrook hire' }));
  const role = { id: QUILLBROOK_ROLE, name: 'Quillbrook crew', can: {} };
  const made = { role, isKept: true, was: null, moved: [] };
  await new DbRoles(db, assert.fail).change(
    id,
    makeRoleChange('role.add', () => made),
  );
  await new DbProfiles(db, scope).keep(makeEmail(), { name: 'Dana Quillbrook' });
  await quillbrookInvitation(db, id);
  await new DbVisits(db).keep(id, makeEmail(), '2026-12-03');
  const [link = ''] = await namesOf(
    db,
    sql<Named>`SELECT id::text AS name FROM kept_links WHERE workspace_id = ${scope}`,
  );
  return { id, link, ...agents };
}

/** Every table of the database that names a workspace on each row, by name. */
export function workspaceTables(db: Kysely<Database>): Promise<string[]> {
  return namesOf(
    db,
    sql<Named>`SELECT table_name AS name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'workspace_id' ORDER BY table_name`,
  );
}

/** A row that carries one name. */
interface Named {
  readonly name: string;
}

/** The names a query reads, in its order. */
export async function namesOf(db: Kysely<Database>, query: RawBuilder<Named>): Promise<string[]> {
  const { rows } = await query.execute(db);
  return rows.map((row) => row.name);
}

/** Every row of the table that belongs to the workspace, as JSON, in one fixed order. */
async function rowsOf(db: Kysely<Database>, table: string, id: string): Promise<readonly unknown[]> {
  const column = sql.ref(`t.${table === 'workspaces' ? 'id' : 'workspace_id'}`);
  const { rows } = await sql<{
    held: readonly unknown[];
  }>`SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),
    '[]'::jsonb) AS held FROM ${sql.table(table)} AS t WHERE ${column} = ${id}::uuid`.execute(db);
  return rows[0]?.held ?? [];
}

/** Everything the workspace holds, by table: its own row and its rows in every workspace table. */
export async function heldBy(db: Kysely<Database>, id: string): Promise<Record<string, readonly unknown[]>> {
  const tables = [...(await workspaceTables(db)), 'workspaces'];
  const held = await Promise.all(tables.map(async (table) => [table, await rowsOf(db, table, id)] as const));
  return Object.fromEntries(held);
}

/** The tables in which the workspace holds no row. */
export function emptyIn(held: Readonly<Record<string, readonly unknown[]>>): string[] {
  return Object.entries(held)
    .filter(([, rows]) => rows.length === 0)
    .map(([table]) => table);
}
