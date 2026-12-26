// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's store of a workspace's statuses and types in memory for the page's tests, held to the shared rules, and
 * a plan open with them.
 */
import {
  canonical,
  meaningStuck,
  removalStuck,
  workProblem,
  workWith,
  workWithout,
  type WorkAsked,
  type WorkEntry,
  type WorkLists,
} from '@vikha/domain';
import type { Opened } from '../src/application/loadPlan.ts';
import { ConflictError } from '../src/application/ports.ts';
import { WorkRefusedError, type WorkStore } from '../src/application/work.ts';
import { plan } from './fixtures.ts';

/** The entry a change makes, as the server holds it: one added under this id. */
function entryOf(asked: Exclude<WorkAsked, { action: 'work.remove' }>, id: string): WorkEntry {
  if (asked.action === 'work.add') {
    return asked.list === 'types'
      ? { list: 'types', entry: { ...asked.entry, id } }
      : { list: 'statuses', entry: { ...asked.entry, id } };
  }
  return asked.list === 'types'
    ? { list: 'types', entry: { ...asked.was, ...asked.entry } }
    : { list: 'statuses', entry: { ...asked.was, ...asked.entry } };
}

/** The server's lists in memory: a change is made over what is held now, or refused as the server refuses it. */
export class FakeWorkStore implements WorkStore {
  lists: WorkLists;
  /** Every change asked, in order. */
  readonly asked: WorkAsked[] = [];

  /** The store holding these lists. */
  constructor(lists: WorkLists) {
    this.lists = lists;
  }

  /** Make the change; an entry it adds is `server-1`, `server-2`... by how many were asked before it. */
  async change(asked: WorkAsked): Promise<WorkLists> {
    this.asked.push(asked);
    if (asked.action !== 'work.add') this.#unchanged(asked);
    this.lists = await Promise.resolve(asked.action === 'work.remove' ? this.#without(asked) : this.#with(asked));
    return this.lists;
  }

  #unchanged({ list, was }: Exclude<WorkAsked, { action: 'work.add' }>): void {
    const held = [...this.lists[list]].find(({ id }) => id === was.id);
    if (canonical(held ?? null) !== canonical(was)) throw new ConflictError('The statuses and types changed');
  }

  #without(asked: Extract<WorkAsked, { action: 'work.remove' }>): WorkLists {
    const about: WorkEntry =
      asked.list === 'types' ? { list: 'types', entry: asked.was } : { list: 'statuses', entry: asked.was };
    if (removalStuck(this.lists, about) !== null) throw new WorkRefusedError('id', 'It is the last one');
    return workWithout(this.lists, about);
  }

  #with(asked: Exclude<WorkAsked, { action: 'work.remove' }>): WorkLists {
    const about = entryOf(asked, `server-${String(this.asked.length)}`);
    const [field] = Object.keys(workProblem(this.lists, about));
    if (field !== undefined) throw new WorkRefusedError(field, 'It cannot be kept');
    if (about.list === 'statuses' && meaningStuck(this.lists, about.entry) !== null)
      throw new WorkRefusedError('means', 'It is the last one');
    return workWith(this.lists, about);
  }
}

/** A plan with these lists and two tasks, as the page has it open. */
export function makeOpenedWork(work: WorkLists): Opened {
  return { plan: { ...plan(), work }, strip: '', state: 'ready' };
}
