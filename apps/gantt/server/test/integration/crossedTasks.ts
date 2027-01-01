// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks two workspaces of one copy keep in Vikha under the same keys: Quillbrook's, planted in every table a task
 * and its priorities have, and Acme's, made, changed and commented on over HTTP as its page does.
 */
import type { NewTask } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { prioritiesChanged } from '../../src/domain/changingPriorities.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import type { Scope } from '../../src/infrastructure/database/queries.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTasks } from '../../src/infrastructure/database/tasks.ts';
import { DbWork } from '../../src/infrastructure/database/work.ts';
import { posted } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { makeAdding, makeAsked, makeHarbor, makeMade } from '../ownProjects.ts';
import { makeSaid, makeTaskAdding, makeTaskChanging } from '../ownTasks.ts';
import { makePriorityAdded, makePriorityGiven } from '../priorities.ts';
import { makeMoving } from '../work.ts';
import type { AcmeBrowser } from './acmeCopy.ts';
import { changed, made } from './savedTasks.ts';

/** The id both workspaces' first task is asked for with. */
const MAKING = '6f1c7a52-3d0e-4b8e-9a41-2c5b7d9e0f13';

/** What the keys of both start with: Acme's by the name of its project, Quillbrook's planted so. */
const PREFIX = 'HARB';

/** Quillbrook's task under the first key Acme gives, with a task it blocks, a line of its history and a comment. */
export async function quillbrookTasks(db: Kysely<Database>, scope: Scope): Promise<void> {
  const project = makeHarbor({ name: 'Quillbrook Harbor' });
  await new DbProjects(db, scope).add(() => ({ project, step: makeMade('quillbrook reason') }), null);
  const store = new DbTasks(db, scope);
  const asked = makeTaskAdding({ title: 'Quillbrook draft', description: 'Quillbrook plans', blocks: ['AC-1'] });
  const key = await made(store, { ...asked, id: MAKING }, PREFIX);
  await changed(
    store,
    key,
    makeTaskChanging({ title: 'Quillbrook draft' }, { title: 'Quillbrook task' }, 'quillbrook reason'),
  );
  await store.say(makeSaid({ key, text: 'Quillbrook words' }));
}

/** A priority of Quillbrook's own, and all of its priorities given its Harbor, one with a word of the project's own. */
export async function quillbrookPriorities(db: Kysely<Database>, scope: Scope): Promise<void> {
  const store = new DbWork(db, scope);
  const why = { by: makeEmail('zora'), comment: 'quillbrook reason', moving: makeMoving() };
  const added = makePriorityAdded({ name: 'Quillbrook rush', note: 'Quillbrook waits' });
  const { priorities } = await store.rank((held, id) => prioritiesChanged(held, added, id), why);
  const ids = priorities.map(({ id }) => id);
  const given = makePriorityGiven({ priorities: { ids, first: 'normal', notes: { high: 'Quillbrook hurries' } } });
  const harbor = { id: 'harbor', name: 'Quillbrook Harbor', isSeen: () => true };
  await store.rank((held) => choiceGiven(held, given, harbor), why);
}

/**
 * Acme's project kept in Vikha made as its page makes one, with a task in it renamed and commented on; the key it is
 * given, when it is not the crossing's own, and what else it is asked for with.
 */
export async function keepTasks(
  browser: AcmeBrowser,
  { key = `${PREFIX}-1`, ...asked }: { readonly key?: string } & Partial<NewTask> = {},
): Promise<void> {
  const [project, task] = [{ project: makeAsked(), change: makeAdding() }, `/api/tasks/${key}`];
  await browser.send('POST /api/projects', posted('/api/projects', project));
  await browser.send('POST /api/tasks', posted('/api/tasks', { ...makeTaskAdding(asked), id: MAKING }));
  const change = makeTaskChanging({ title: 'Checkout' }, { title: 'Pay' });
  await browser.send(`POST ${TASK}`, posted(task, change));
  await browser.send(`POST ${TASK}/comments`, posted(`${task}/comments`, { text: 'Ready' }));
}

/** The route of one task. */
const TASK = '/api/tasks/:key';
