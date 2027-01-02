// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One run of Acme's copy beside Quillbrook in one database: the copy made, Quillbrook planted, every route and tool
 * called as Acme's person and agent, and what came of it gathered for the cross-workspace test.
 *
 * @remarks
 * Quillbrook's rows are read before the first call and after the last, Acme's workspace deleted by its owner at the
 * end; Acme's own rows are read just before that delete.
 */
import { sql, type Kysely } from 'kysely';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import {
  callEveryTool,
  leaveForGood,
  manageAgentKey,
  inviteEverything,
  readEverything,
  writeEverything,
} from './acmeCalls.ts';
import { connectEverything, manageConnections } from './acmeClients.ts';
import { withMatch } from '../../src/domain/trackerMatch.ts';
import { makeEmail } from '../factories.ts';
import { AcmeBrowser, acmeHeld, seedAcme, wiredCopy, type Called, type WiredCopy } from './acmeCopy.ts';
import { toolCalls } from './acmeTools.ts';
import { keepTasks, linkTasks } from './crossedTasks.ts';
import { withMigrated } from './databases.ts';
import {
  emptyIn,
  heldBy,
  namesOf,
  plantQuillbrook,
  QUILLBROOK_MARKS,
  workspaceTables,
  type Planted,
} from './quillbrook.ts';

/** What one run gave: the routes and tools offered and called, every answer's status, and the rows before and after. */
interface Crossing {
  readonly routes: readonly string[];
  readonly calledRoutes: readonly string[];
  readonly tools: readonly string[];
  readonly calledTools: readonly string[];
  readonly statuses: Readonly<Record<string, number>>;
  /** The labels of the answers that hold anything only Quillbrook holds. */
  readonly leaks: readonly string[];
  readonly tables: readonly string[];
  /** The tables in which Quillbrook held nothing before the calls: none, when it was planted in every one. */
  readonly emptyBefore: readonly string[];
  readonly before: Readonly<Record<string, unknown>>;
  readonly after: Readonly<Record<string, unknown>>;
  readonly acme: Readonly<Record<string, unknown>>;
  /** The workspaces the database holds after Acme's was deleted, by name. */
  readonly left: readonly string[];
}

/** The routes and statuses of the answers, and those that hold one of Quillbrook's marks or its id. */
function answered(
  answers: readonly Called[],
  quillbrook: string,
): Pick<Crossing, 'calledRoutes' | 'statuses' | 'leaks'> {
  const marks: readonly string[] = [...QUILLBROOK_MARKS, quillbrook];
  return {
    calledRoutes: [...new Set(answers.map((answer) => answer.route))].sort(),
    statuses: Object.fromEntries(answers.map((answer) => [answer.label, answer.status])),
    leaks: answers
      .filter((answer) => marks.some((mark) => answer.body.toLowerCase().includes(mark)))
      .map((a) => a.label),
  };
}

/** The workspaces the database holds, by name. */
function workspaceNames(db: Kysely<Database>): Promise<string[]> {
  return namesOf(db, sql`SELECT name FROM workspaces ORDER BY name`);
}

/** Why Acme's owner is said to be Dana of the plan. */
const MATCHED = { by: makeEmail(), comment: '', summary: 'Dana is dev-1' };

/** Every call of Acme's person and agent but the last, which deletes Acme; the tools the agent was offered. */
export async function everyCall(browser: AcmeBrowser, copy: WiredCopy, quillbrook: Planted): Promise<string[]> {
  await readEverything(browser);
  await writeEverything(browser);
  await copy.services.workspace.edit((held) => withMatch(held, held.settings.owner ?? '', 'dev-1'), MATCHED);
  await keepTasks(browser);
  await linkTasks(browser, quillbrook.link);
  await inviteEverything(browser);
  await connectEverything(browser, quillbrook);
  await manageConnections(browser, quillbrook);
  const tools = await callEveryTool(browser);
  await manageAgentKey(browser, copy.services.workspace.held()?.id ?? '', quillbrook.id);
  return tools;
}

/** Plant Quillbrook beside the wired copy, make every call as Acme, and gather what came of it. */
async function crossing(db: Kysely<Database>, copy: WiredCopy): Promise<Crossing> {
  const acme = copy.services.workspace.held()?.id ?? '';
  await seedAcme(db, acme);
  const quillbrook = await plantQuillbrook(db);
  const before = await heldBy(db, quillbrook.id);
  const browser = new AcmeBrowser(copy.app);
  const tools = await everyCall(browser, copy, quillbrook);
  const held = await acmeHeld(db, acme);
  await leaveForGood(browser);
  return {
    ...answered(browser.answers, quillbrook.id),
    ...{
      routes: copy.routes,
      tools,
      calledTools: toolCalls()
        .map(([name]) => name)
        .sort(),
    },
    ...{ tables: await workspaceTables(db), emptyBefore: emptyIn(before), before },
    ...{ after: await heldBy(db, quillbrook.id), acme: held, left: await workspaceNames(db) },
  };
}

/** Run the body over the copy wired on a throwaway database, the copy's own connections closed after it. */
export function withCopy<T>(body: (db: Kysely<Database>, copy: WiredCopy) => Promise<T>): Promise<T> {
  return withMigrated(async (db, url) => {
    const copy = await wiredCopy(url);
    try {
      return await body(db, copy);
    } finally {
      await copy.db.destroy();
    }
  });
}

/** One run over a throwaway database. */
export function crossed(): Promise<Crossing> {
  return withCopy(crossing);
}
