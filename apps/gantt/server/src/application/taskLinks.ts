// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One link between two tasks made, taken away or put back: judged over the tasks and the links as they are kept at that
 * moment, kept with a line in the history of both, and answered as the plan shows it from then on.
 *
 * @security every link and task asked for - one the person asking does not see is refused as one there is none of
 */
import type { GanttItem, GanttPlan, TaskLink } from '@vikha/domain';
import type { KeptLink } from '../domain/keptLinks.ts';
import { movedIn } from '../domain/linksTold.ts';
import { LinkTurns } from '../domain/linkTurns.ts';
import type { TasksWritten } from '../domain/ownTasks.ts';
import type { LinkAdding, LinkChanging } from '../domain/savingLinks.ts';
import { signedBy } from '../domain/signingChanges.ts';
import { itemCalled } from '../domain/taskSaid.ts';
import { afterKept } from './afterSave.ts';
import { NotFoundError } from './money.ts';
import { TaskSaves, type TaskAsker, type TaskBooks } from './taskSaves.ts';

/** A link after what was done to it, one taken away as it was, and its tasks with their new lines. */
export interface LinkKept {
  readonly link: TaskLink;
  readonly moved: readonly GanttItem[];
}

/** What is done with one link, and why; the link as it is then, or was. */
interface Doing {
  readonly comment: string | null;
  readonly turn: (turns: LinkTurns) => KeptLink;
}

/** The link as it is from then on, or was, for a person whose plan still has both its tasks. */
function linkAfter({ items }: GanttPlan, link: KeptLink): TaskLink {
  const isSeen = [link.from, link.to].every((key) => itemCalled(items, key) !== undefined);
  if (!isSeen) throw new NotFoundError(link.id);
  return { ...link };
}

/** The links between tasks, one at a time. */
export class TaskLinksService {
  readonly #books: TaskBooks;
  readonly #saves: TaskSaves;

  /** A service over the books the tasks are kept with. */
  constructor(books: TaskBooks) {
    this.#books = books;
    this.#saves = new TaskSaves(books);
  }

  /**
   * Link the two tasks.
   *
   * @throws LinkRefusedError saying why it may not be so; RefusedError for one the plan does not name; NoLongerInError
   *   for one whose place changed before it was written; nothing kept.
   */
  add(asker: TaskAsker, { link, comment }: LinkAdding): Promise<LinkKept> {
    return this.#done(asker, { comment, turn: (turns) => turns.make(link) });
  }

  /**
   * Take the link with this id away, or put it back under it; one that is so already stays as it is.
   *
   * @throws as `add`.
   */
  change(asker: TaskAsker, id: string, { action, comment }: LinkChanging): Promise<LinkKept> {
    return this.#done(asker, {
      comment,
      turn: (turns) => (action === 'link.remove' ? turns.take(id) : turns.putBack(id)),
    });
  }

  /**
   * Keep what is done with the link, and answer with it.
   *
   * @throws as `add`; NotFoundError once it is kept, for one who sees a task of it no more by the time it is answered.
   */
  async #done(asker: TaskAsker, { comment, turn }: Doing): Promise<LinkKept> {
    const keys = await this.#books.keys();
    const done = Promise.withResolvers<{ readonly link: KeptLink; readonly written: TasksWritten }>();
    await this.#saves.kept(asker, ({ saver }) =>
      this.#books.store.change((held, fresh) => {
        const turns = new LinkTurns({ held, written: { about: null, tasks: [], lines: [] }, saver, fresh }, comment);
        const link = turn(turns);
        const written = signedBy({ ...turns.written(), about: link.from }, asker.agent);
        done.resolve({ link: written.links?.made[0] ?? link, written });
        return written;
      }, keys),
    );
    const seen = await afterKept(() => this.#saves.seen(asker));
    const { link, written } = await done.promise;
    return { link: linkAfter(seen, link), moved: movedIn(seen, written) };
  }
}
