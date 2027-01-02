// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shop's page as GanttApp keeps it, over the page's keeper and a server in memory: each task it saves is made by
 * the design system's own functions, as its form, its board and its conversation make it.
 */
import type { WorkLists } from '@vikha/domain';
import type { LinkEdits } from '../../design-system/index.d.ts';
import type { WindowTask, WindowTaskChange } from '../src/application/ownTaskChange.ts';
import { OwnTasksKeeper, type OwnTasksStore } from '../src/application/ownTasks.ts';
import type { SavedLink, SavedLinks, SavedTask, WindowLink, WindowLinkChange } from '../src/application/taskLinks.ts';
import { prepare } from '../src/domain/plan.ts';
import type { openDesignSystem } from './designSystem.ts';
import { FakeOwnTasks, storeOver } from './fakeOwnTasks.ts';
import { makeOpenedShop, makeShop } from './ownTasks.ts';

/** Who works on the page, and when. */
const WRITER = { by: 'dev-1', at: '2026-12-03T14:05', comment: null };

/** What a rename of «Checkout» in its form asks the server for. */
export const RENAMED = { was: { title: 'Checkout' }, task: { title: 'Pay' }, comment: null };

/** What a card carried to «In Progress» and then to «Done» asks the server for. */
export const MOVED_TWICE = [
  { was: { state: 'todo' }, task: { state: 'progress' }, comment: null },
  { was: { state: 'progress' }, task: { state: 'done' }, comment: null },
];

/** What the person says in a form, with the links they change and the reason they give. */
type Typed = Partial<WindowTask> & { readonly why?: string; readonly edits?: LinkEdits };

/** The form of a task: the plan and the task it was opened on, and what it held then. */
interface OpenForm {
  readonly shop: ReturnType<typeof makeShop>;
  readonly task: WindowTask;
  readonly holds: WindowTask;
}

/** The shop open on the page. */
export class ShopPage {
  readonly server: FakeOwnTasks;
  readonly keeper: OwnTasksKeeper;
  readonly #design: Awaited<ReturnType<typeof openDesignSystem>>;
  readonly #work: WorkLists;
  #shop: ReturnType<typeof makeShop>;

  /** The page on these tasks; `store` stands before the server when it is given. */
  constructor(
    design: Awaited<ReturnType<typeof openDesignSystem>>,
    {
      items,
      work,
      store,
    }: { items: readonly WindowTask[]; work: WorkLists; store?: (server: FakeOwnTasks) => Partial<OwnTasksStore> },
  ) {
    this.#design = design;
    this.#work = work;
    this.server = new FakeOwnTasks(items, work);
    this.keeper = new OwnTasksKeeper(storeOver(this.server, store?.(this.server)));
    this.#shop = makeShop(items, work);
    this.keeper.show(makeOpenedShop(items, work));
  }

  /** The task as the page shows it. */
  task(key: string): WindowTask {
    const task = this.#shop.byKey[key];
    if (task === undefined) throw new Error(`The page shows no ${key}`);
    return task;
  }

  /** Show the tasks as the server has them now. */
  readAgain(): void {
    this.hear();
    this.draw();
  }

  /** Draw the tasks as the server has them now, with no plan heard: what a refusal alone told of them. */
  draw(): void {
    this.#shop = { ...makeShop([...this.server.tasks.values()], this.#work), links: this.server.links.all() };
  }

  /** The links the page shows, each in short. */
  links(): string[] {
    return (this.#shop.links ?? []).map(({ id, kind, from, to }) => [id, from, kind, to].join(' '));
  }

  /** The plan as the server has it now is on its way to the page: heard, and not drawn yet. */
  hear(): void {
    this.keeper.show(makeOpenedShop([...this.server.tasks.values()], this.#work));
  }

  /** «Refresh» pressed: the tasks as the server has them now, answered to the press and not drawn yet. */
  refresh(): Promise<unknown> {
    const { plan } = makeOpenedShop([...this.server.tasks.values()], this.#work);
    return this.keeper.refreshed(Promise.resolve({ data: prepare(plan) }));
  }

  /** Open the form of a task, which keeps the plan it was opened on. */
  open(key: string): OpenForm {
    const { GanttItems: items, GanttWork: lists } = this.#design;
    const [task, work] = [this.task(key), lists.of(this.#shop)];
    const left = items.leftOf(this.#shop, task);
    const shown = {
      blockedNote: task.blockedNote ?? '',
      description: task.description ?? '',
      ...{ remaining: left, leftSeen: left },
    };
    const holds = { ...task, ...shown, kind: lists.kindOf(work, task).id, state: lists.stateOf(work, task).id };
    return { shop: this.#shop, task, holds };
  }

  /** Change a task in its form, opened now or before. */
  edit(key: string, { why = '', edits, ...typed }: Typed, form = this.open(key)): Promise<SavedTask> {
    const { shop, task, holds } = form;
    const next = this.#design.GanttItems.apply(shop, task, { ...holds, ...this.#picked(typed) }, WRITER);
    return this.#save(next, { action: 'item.edit', comment: why, ...(edits && { links: edits }) });
  }

  /** Make a task in the form opened there. */
  make(at: { project: string | null; parent?: string }, { why = '', edits, ...typed }: Typed): Promise<SavedTask> {
    const { GanttItems: items, GanttWork: lists } = this.#design;
    const blank = items.blank(this.#shop, at);
    const work = lists.of(this.#shop);
    const [kind, state] = [lists.kindOf(work, blank).id, lists.stateOf(work, blank).id];
    return this.#save(items.apply(this.#shop, null, { ...blank, kind, state, ...this.#picked(typed) }, WRITER), {
      action: 'item.create',
      comment: why,
      ...(edits && { links: edits }),
    });
  }

  /** Carry a card to the status: shown at once, put back when it is refused. */
  async move(key: string, state: string): Promise<WindowTask> {
    const was = this.task(key);
    const next = this.#design.GanttItems.apply(this.#shop, was, { ...was, ...this.#picked({ state }) }, WRITER);
    this.#put(next);
    try {
      return await this.#save(next, { action: 'item.edit', comment: '' });
    } catch (error: unknown) {
      this.#put(was);
      throw error;
    }
  }

  /** Write on a task, in answer to a message when one is named. */
  say(key: string, words: string, to?: string): Promise<WindowTask> {
    const next = this.#design.GanttItems.comment(this.task(key), words, WRITER.by, WRITER.at, to);
    return this.#save(next, { action: 'item.comment', comment: '' });
  }

  /** Make, take away or put back a link in the window of a task, as GanttApp puts the answer into its plan. */
  async link(link: WindowLink, change: WindowLinkChange): Promise<SavedLink> {
    const saved = await this.keeper.saveLink(link, change);
    const [made, removed] = change.action === 'link.remove' ? [[], [saved.link.id ?? '']] : [[saved.link], []];
    this.#putLinks({ made, removed, moved: saved.moved });
    return saved;
  }

  /** What the lists put on a task for a status and a type picked in them. */
  #picked(typed: Partial<WindowTask>): Partial<WindowTask> {
    const { GanttWork: lists } = this.#design;
    const work = lists.of(this.#shop);
    const type = work.types.find(({ id }) => id === typed.kind);
    return {
      ...typed,
      ...(typeof typed.state === 'string' ? lists.put(work, typed.state) : {}),
      ...(type === undefined ? {} : { type: lists.baseOf(type) }),
    };
  }

  async #save(next: WindowTask, change: Omit<WindowTaskChange, 'by' | 'summary'>): Promise<SavedTask> {
    const saved = await this.keeper.save(next, { ...change, by: WRITER.by, summary: 's' });
    const { linked, ...kept } = saved;
    if (linked !== undefined) this.#putLinks(linked);
    this.#put({ ...next, ...kept });
    return saved;
  }

  #putLinks(saved: SavedLinks): void {
    this.#shop = this.#design.GanttLinks.put(this.#shop, saved);
    for (const task of saved.moved) this.#put(task);
  }

  #put(task: WindowTask): void {
    this.#shop = this.#design.GanttKinds.put(this.#shop, task);
  }
}

/** How the page comes to hear of what the server has now: by the plan read again, and by «Refresh». */
export const PLAN_HEARD: readonly [string, (page: ShopPage) => unknown][] = [
  [
    'the plan read again',
    (page: ShopPage): void => {
      page.readAgain();
    },
  ],
  ['Refresh', (page: ShopPage): Promise<unknown> => page.refresh()],
];
