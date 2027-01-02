// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person who entered a copy says which of its tracker's people they are (#274): the tracker's people offered, the
 * match kept through the workspace with its history, changed or undone, from the page or by an agent.
 *
 * @remarks
 * A match, not a sign-in: it proves nothing and lets no one in (`domain/trackerMatch.ts`). The person who enters a
 * copy by name is its owner, so only the owner's match is kept; a person signed in elsewhere is matched by the team's
 * records, as before. A copy that pulls no tracker has nobody to offer.
 */
import { RefusedError } from '../domain/recording.ts';
import type { Team } from '../domain/team.ts';
import { isUnmatched, personOnChart, withMatch, type TrackerPerson } from '../domain/trackerMatch.ts';
import { NotOwnerError, roleIn, type Workspace } from '../domain/workspace.ts';
import type { WorkspaceEdit } from '../domain/workspaceChange.ts';
import { afterKept } from './afterSave.ts';
import type { Parts } from './copyParts.ts';
import type { WorkspaceEntry } from './workspacePorts.ts';

/** What matching reads and keeps of the copy: its workspace, the tracker and plan, its team, an edit with history. */
interface MatchedCopy {
  held(): Workspace | null;
  parts(): Pick<Parts, 'plans' | 'tracker'>;
  team(): Promise<Team>;
  edit(edit: WorkspaceEdit, entry: WorkspaceEntry): Promise<Workspace>;
}

/** The tracker's people offered to a person: who they are now, and whether to ask them right after entering. */
interface TrackerMatchOffer {
  /** The tracker's name, as the workspace calls it. */
  readonly tracker: string;
  readonly people: readonly TrackerPerson[];
  /** The tracker person the chart names them as now; null: nobody. */
  readonly current: string | null;
  /** They never said, and the team names nobody by their email. */
  readonly asks: boolean;
}

/** A match asked: the tracker person (null: nobody), why, and the words the history's summary starts with. */
interface MatchAsked {
  readonly person: string | null;
  readonly comment: string;
  /** Empty from the page; `Agent: ` or `Agent on behalf of <person>: ` from an agent. */
  readonly lead: string;
}

/** Why anyone but the copy's owner is refused. */
const OWNER_ONLY = "Only the copy's owner, who entered it by name, says who they are in the tracker";

/** Why a copy that pulls no tracker refuses a match. */
const NO_TRACKER = 'No tracker is connected, so there is nobody to match';

/** Matching the person who entered to one of the tracker's people. */
export class TrackerMatchService {
  readonly #copy: MatchedCopy;

  /** Over the copy's workspace. */
  constructor(copy: MatchedCopy) {
    this.#copy = copy;
  }

  /**
   * The tracker's people offered to the copy's owner, by their email or null; null in an empty copy, one nobody
   * entered yet, and one that pulls no tracker.
   *
   * @throws NotOwnerError when someone but the owner asks.
   */
  async offer(by: string | null): Promise<TrackerMatchOffer | null> {
    const held = this.#copy.held();
    const email = held === null ? undefined : (by ?? held.settings.owner);
    const { tracker } = this.#copy.parts();
    if (held === null || email === undefined || tracker === null) return null;
    if (roleIn(held.settings, email) !== 'owner') throw new NotOwnerError(OWNER_ONLY);
    return this.#offerTo(held, email, tracker);
  }

  /**
   * Keep the owner (by their email, or null) matched as asked, logged with why, and offer again.
   *
   * @throws RefusedError when the copy holds no workspace, nobody entered it, it pulls no tracker or the tracker does
   * not bring that person; NotOwnerError when someone but the owner asks; LostAnswerError when it was kept and could
   * not be offered again.
   */
  async match(by: string | null, asked: MatchAsked): Promise<TrackerMatchOffer> {
    const email = this.#emailAsking(by);
    const offer = await this.offer(email);
    if (offer === null) throw new RefusedError(NO_TRACKER);
    const named = offer.people.find(({ id }) => id === asked.person) ?? null;
    if (asked.person !== null && named === null) {
      throw new RefusedError(`${asked.person} is not among the tracker's people`);
    }
    const said = named === null ? 'Not matched to anyone' : `Matched to ${named.name}`;
    const entry = { by: email, comment: asked.comment, summary: `${asked.lead}${said} in ${offer.tracker}` };
    const kept = await this.#copy.edit((held) => withMatch(held, email, asked.person), entry);
    return afterKept(() => this.#offerTo(kept, email, offer.tracker));
  }

  /** The tracker's people offered to the person with this email in this workspace. */
  async #offerTo(held: Workspace, email: string, tracker: string): Promise<TrackerMatchOffer> {
    const [team, built] = [await this.#copy.team(), await this.#copy.parts().plans.last()];
    const people = built.plan.people.map(({ id, name }) => ({ id, name }));
    const { settings } = held;
    return { tracker, people, current: personOnChart(settings, team, email), asks: isUnmatched(settings, team, email) };
  }

  /**
   * The email of the person asking, in lower case: the one given, or the owner's for null; whether they are the owner
   * is the offer's to say.
   *
   * @throws RefusedError when the copy holds no workspace or nobody entered it.
   */
  #emailAsking(by: string | null): string {
    const held = this.#copy.held();
    if (held === null) throw new RefusedError('This copy holds no workspace');
    const email = by ?? held.settings.owner;
    if (email === undefined) throw new RefusedError('Nobody has entered this copy yet');
    return email.toLowerCase();
  }
}
