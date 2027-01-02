// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha and the links between them at the local server (`apps/gantt/server/src/interface/taskBodies.ts`
 * says what it takes) as the page's OwnTasksStore.
 */
import type { OwnTasksStore } from '../application/ownTasks.ts';
import type { Fetch } from './serverAnswer.ts';
import { savedLinkOf, savedTaskOf } from './taskAnswer.ts';
import { saveSender } from './taskSending.ts';

/** Where the tasks are saved, and where the links. */
const [TASKS, LINKS] = ['/api/tasks', '/api/task-links'];

/**
 * The tasks over HTTP: each request about one answered with the task as kept, each about a link with the link and both
 * its tasks, each making of a task given an id by `newId`.
 */
export function httpOwnTasks(fetchFn: Fetch<'POST'>, newId: () => string): OwnTasksStore {
  const send = saveSender(fetchFn);
  const at = (key: string): string => `/${encodeURIComponent(key)}`;
  return {
    newId,
    add: (asked) => send(TASKS, asked, savedTaskOf),
    change: (key, asked) => send(TASKS + at(key), asked, savedTaskOf),
    comment: (key, asked) => send(`${TASKS}${at(key)}/comments`, asked, savedTaskOf),
    addLink: (asked) => send(LINKS, asked, savedLinkOf),
    changeLink: (id, asked) => send(LINKS + at(id), asked, savedLinkOf),
  };
}
