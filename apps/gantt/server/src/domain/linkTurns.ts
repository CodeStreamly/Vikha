// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links a save makes, takes away and puts back one after another, each judged over the plan as the ones before it
 * left it, and the line each leaves in the histories of its two tasks.
 *
 * @security every link made, taken away or put back - none is changed before the rights of who asks were judged over it
 */
import type { LinkEnds } from '@vikha/domain';
import type { KeptLink, LinksWritten } from './keptLinks.ts';
import { linkedNow } from './linkedNow.ts';
import { linkLines, type LinkTurn } from './linkLines.ts';
import { LinkRefusedError, type LinkOf } from './linkRefusals.ts';
import { linkAllowed, refusePuttingBack, refuseTaking, type Linking } from './linkRights.ts';
import type { TasksHeld, TasksWritten } from './ownTasks.ts';
import type { TaskSaver } from './savingTasks.ts';
import type { ChangeMade } from './taskLines.ts';
import { sightNow } from './taskPlaces.ts';
import { filled } from './values.ts';

/** What a save keeps beside its links; `about`, the task it is of, null for a save of links alone. */
type Written = Omit<TasksWritten, 'about'> & { readonly about: string | null };

/** A save that changes links: what it is made to, what it keeps beside them, who saves, and an id no link has yet. */
export interface LinksSaving {
  readonly held: TasksHeld;
  readonly written: Written;
  readonly saver: TaskSaver;
  readonly fresh: () => string;
}

/** The tasks held with those the save changed or made in their places. */
function heldAfter(held: TasksHeld, { tasks }: Written): TasksHeld {
  const after = new Map([...held.tasks, ...tasks].map((task) => [task.key, task]));
  return { ...held, tasks: [...after.values()] };
}

/** The links of one save. */
export class LinkTurns {
  /** What they are judged over, the tasks as the save leaves them. */
  readonly #over: Linking;
  readonly #saving: LinksSaving;
  readonly #made: ChangeMade;
  readonly #turns: (LinkTurn & { readonly link: KeptLink; readonly isBack: boolean })[] = [];

  /** The links of this save, changed for this reason. */
  constructor(saving: LinksSaving, comment: string | null) {
    const { held, written, saver } = saving;
    const { by, at, rights, sight, plan } = saver;
    const after = heldAfter(held, written);
    const isMaking = after.tasks.length > held.tasks.length;
    this.#over = {
      ...{ now: linkedNow(after, plan), rights, making: isMaking ? written.about : null },
      sight: sightNow(after, sight),
    };
    this.#saving = saving;
    this.#made = { by, at, comment: filled(comment?.trim()) };
  }

  /** What the next link is judged over: the links as those before it left them. */
  get over(): Linking {
    const { now, ...over } = this.#over;
    const isThere = new Map(this.#turns.map((turn) => [turn.link.id, turn.isThere]));
    const more = this.#turns.filter((turn) => turn.isThere).map(({ link }) => link);
    const left = now.links.filter(({ id }) => id === null || !isThere.has(id));
    return { ...over, now: { ...now, links: [...left, ...more] } };
  }

  /**
   * Make this link, and answer with it.
   *
   * @throws LinkRefusedError.
   */
  make(asked: LinkEnds, of?: LinkOf): KeptLink {
    const ends = linkAllowed(this.over, asked, of);
    const { by, at } = this.#saving.saver;
    return this.#turn({ id: this.#saving.fresh(), ...ends, by, at }, { isThere: true });
  }

  /**
   * Take the link with this id away and answer with it as it was; one that is gone already stays so.
   *
   * @throws LinkRefusedError.
   */
  take(id: string, of?: LinkOf): KeptLink {
    const { over } = this;
    const { links, linkGone } = this.#saving.held;
    const there = links.find((one) => one.id === id);
    const link = there ?? linkGone(id);
    refuseTaking(over, link ?? over.now.links.find((one) => one.id === id), of);
    if (link === undefined) throw new LinkRefusedError({ kind: 'tracker' }, of);
    const isThere = over.now.links.some((one) => one.id === id);
    return isThere ? this.#turn(link, { isThere: false }) : link;
  }

  /**
   * Put the link with this id back as it was and answer with it; one that is there stays so.
   *
   * @throws LinkRefusedError.
   */
  putBack(id: string): KeptLink {
    const { links, linkGone } = this.#saving.held;
    const gone = linkGone(id);
    const known = gone ?? links.find((one) => one.id === id);
    if (known === undefined) throw new LinkRefusedError({ kind: 'gone' });
    refusePuttingBack(this.over, known);
    return gone === undefined ? known : this.#turn(known, { isThere: true, isBack: true });
  }

  /** What the save keeps with them; as it was when none changed. */
  written(): Omit<TasksWritten, 'about'> {
    const { written } = this.#saving;
    if (this.#turns.length === 0) return written;
    const lines = this.#turns.flatMap((turn) => linkLines(this.#over.now, turn));
    return { ...written, lines: [...written.lines, ...lines], links: this.#links() };
  }

  /** What is kept of the links themselves. */
  #links(): LinksWritten {
    const { by, at } = this.#saving.saver;
    const there = this.#turns.filter(({ isThere }) => isThere);
    return {
      made: there.filter(({ isBack }) => !isBack).map(({ link }) => link),
      removed: this.#turns.filter(({ isThere }) => !isThere).map(({ link: { id } }) => ({ id, by, at })),
      back: there.filter(({ isBack }) => isBack).map(({ link }) => link.id),
    };
  }

  /** What becomes of the link, by who saves, for the reason of the save; the link. */
  #turn(
    link: KeptLink,
    { isThere, isBack = false }: { readonly isThere: boolean; readonly isBack?: boolean },
  ): KeptLink {
    this.#turns.push({ link, isThere, isBack, made: this.#made });
    return link;
  }
}
