// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing a person in and out: the sign-in started, its answer turned into a session, each request's session checked
 * with the sign-in server and renewed when its access token has expired.
 */
import { memberByEmail } from '../domain/team.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import type { WorkspaceRole } from '../domain/workspace.ts';
import type { Identities, Secrets } from './ports.ts';
import type {
  Admission,
  Carried,
  Door,
  Entrance,
  Finished,
  Known,
  NotSignedIn,
  Renewing,
  Session,
  SignedIn,
  SignInAnswer,
  SignInProof,
  Standing,
} from './signInPorts.ts';
import { proving } from './signInProof.ts';
import { NOT_NAMED, notAdmitted, unproven } from './signInRefusals.ts';

/** A sign-in begun: where the browser goes, and the proof it keeps until its answer comes back. */
interface Begun {
  readonly url: string;
  readonly proof: SignInProof;
}

/**
 * The person signed in, as the page is told: their name, email and photo, who they are in the team (null when
 * nobody) and their role in the workspace.
 */
interface Viewer {
  readonly name: string;
  readonly email: string;
  readonly picture: string | null;
  readonly member: string | null;
  readonly role: WorkspaceRole;
}

/** Signing in and out over the copy's sign-in server. */
export class SignInService {
  readonly #identities: Identities;
  readonly #secrets: Secrets;
  readonly #door: Door;

  /** Sign-in over this server, its proofs from these secrets, into the copy through this door. */
  constructor(identities: Identities, secrets: Secrets, door: Door) {
    this.#identities = identities;
    this.#secrets = secrets;
    this.#door = door;
  }

  /**
   * The person as the page is told, on the chart as they matched themselves, else as the team names their email.
   *
   * @security an account that merely claims a colleague's address - nobody: only an email vouched for names a member
   */
  async viewer(person: SignedIn): Promise<Viewer> {
    const { name, email, picture } = person;
    if (!person.emailVerified) return { name, email, picture, member: null, role: 'member' };
    const member = personOnChart(this.#door.held()?.settings ?? {}, await this.#door.team(), email);
    return { name, email, picture, member, role: this.#door.roleOf(email) };
  }

  /** The ways a person may sign in with. */
  ways(): readonly string[] {
    return this.#identities.ways();
  }

  /**
   * Start a sign-in this way at the address `back`, where its answer ends up; null when the copy does not offer the
   * way.
   */
  begin(way: string, back: string): Begun | null {
    if (!this.#identities.ways().includes(way)) return null;
    const { returns } = this.#identities;
    const { proof, asked } = proving(this.#secrets, (secret) => returns?.state(secret, back) ?? secret);
    return { url: this.#identities.startUrl(way, this.#answered(back), asked), proof };
  }

  /** The address the provider answers a sign-in begun at `back`: the registered one, where there is one. */
  #answered(back: string): string {
    return this.#identities.returns?.registered() ?? back;
  }

  /**
   * Where an answer with this state that came to `back` belongs: the address its sign-in began at; null when to none.
   */
  belongsAt(state: string | undefined, back: string): string | null {
    const { returns } = this.#identities;
    if (returns === null) return back;
    return state === undefined ? null : returns.backOf(state);
  }

  /**
   * The session for the code the provider sent back, and whose it is, only for someone who belongs to a workspace of
   * the copy or has an open invitation into one, or for anyone where the copy is open to them, to make their own.
   *
   * @remarks
   * Anyone with an account at the provider can come back with a code; a person whose verified email belongs nowhere
   * in the copy and is invited nowhere gets no session: one already made is ended at once and the reason goes back to
   * the page. Somebody who comes by an `entrance` (an invitation) is let in by it alone, never as a member besides.
   */
  async finish(answer: SignInAnswer, proof: SignInProof, entrance: Entrance | null = null): Promise<Finished> {
    const { admits, enters } = this.#by(entrance);
    const came = { ...answer, back: this.#answered(answer.back) };
    const exchanged = await this.#identities.exchange(came, proof, admits);
    if (!exchanged.ok) return exchanged;
    const person = await this.#identities.person(exchanged.session.access);
    const refusal = person === null ? null : await enters(person);
    if (person !== null && refusal === null) return { ...exchanged, person };
    await this.#identities.end(exchanged.session.access);
    return refusal ?? NOT_NAMED;
  }

  /** The entrance a person comes in by, on an address vouched for only; without one, the copy's own word, twice. */
  #by(entrance: Entrance | null): Entrance {
    const own: Admission = (person) => this.#refusal(person);
    if (entrance === null) return { admits: own, enters: own };
    const vouched = (word: Admission): Admission => {
      return (person) => (this.#vouched(person) ? word(person) : Promise.resolve(unproven(person.email)));
    };
    return { admits: vouched(entrance.admits), enters: vouched(entrance.enters) };
  }

  /** Why this person may not come in; null when they belong to the copy, are invited, or it is open to anybody. */
  async #refusal(person: SignedIn): Promise<NotSignedIn | null> {
    const isIn = (await this.#admits(person)) || (await this.#invited(person)) || (await this.#isNewcomer(person));
    return isIn ? null : notAdmitted(person.email);
  }

  /** Does an open invitation wait for this vouched-for person? */
  async #invited(person: SignedIn): Promise<boolean> {
    return this.#vouched(person) && this.#door.isInvited(person.email);
  }

  /**
   * The vouched-for account a live session is of, its access token renewed when refused, in a workspace or in none (#388);
   * null for a session that names nobody now, or an address nobody vouches for.
   *
   * @security an account in no workspace - known only to be told so, to be shown the invitations sent to its address
   * and accept one, and, on a copy on its own machine or one open to them, to make a workspace; everything else asks
   * `standing`
   */
  async account(carried: Carried, renewing: Renewing): Promise<Known | null> {
    const known = await this.#known(carried, renewing);
    return known !== null && this.#vouched(known.person) ? known : null;
  }

  /**
   * The account as `account` knows it and whether it is in a workspace, the session's token checked
   * once for both, the workspace with the id `at` looked at first; null as `account`.
   *
   * @security an account in no workspace - it is somebody only where `isIn` holds; the rest may only be told who it is
   */
  async standing(carried: Carried, renewing: Renewing, at: string | null = null): Promise<Standing | null> {
    const known = await this.account(carried, renewing);
    return known === null ? null : { ...known, isIn: await this.#admits(known.person, at) };
  }

  /**
   * `standing` of a session its browser keeps only while it names somebody: one of an address nobody vouches for is
   * ended at the server before it is known to name nobody, so nothing of it is live once the browser drops it.
   */
  async standingOrEnded(carried: Carried, renewing: Renewing): Promise<Standing | null> {
    const known = await this.#known(carried, renewing);
    if (known === null) return null;
    if (this.#vouched(known.person)) return { ...known, isIn: await this.#admits(known.person) };
    await this.end(known.renewed ?? carried);
    return null;
  }

  /**
   * The person the session's tokens name, renewing an expired access token; null when neither opens it.
   *
   * @remarks
   * A renewed session is told at once: the token it was renewed by is used up, whatever fails after.
   */
  async #known(carried: Carried, renewing: Renewing): Promise<Known | null> {
    const person = carried.access === undefined ? null : await this.#identities.person(carried.access);
    if (person !== null) return { person, renewed: null };
    if (carried.refresh === undefined) return null;
    const renewed = await this.#identities.renew(carried.refresh);
    if (renewed === null) return null;
    renewing(renewed);
    const again = await this.#identities.person(renewed.access);
    return again === null ? null : { person: again, renewed };
  }

  /**
   * Did this person sign in through a way the copy offers, by an email it vouches for?
   *
   * @remarks
   * The way matters: an account made at the sign-in server with a password and someone else's address is not that
   * person, whatever its email says.
   */
  #vouched(person: SignedIn): boolean {
    const offered = this.#identities.ways();
    return person.emailVerified && person.ways.some((way) => offered.includes(way));
  }

  /**
   * Is this vouched-for person in any of the copy's workspaces, the one with the id `at` looked at first?
   *
   * @remarks
   * The first of the first workspace's team in becomes its owner when it has none; nobody else ever does. The team is
   * read before anybody is judged: that takes a changed team file into the settings the workspaces are judged by.
   *
   * @security a sign-in - one whose place in a workspace is no longer active is in none, whatever the team's cards say
   */
  async #admits(person: SignedIn, at: string | null = null): Promise<boolean> {
    if (!this.#vouched(person)) return false;
    const isOnTeam = memberByEmail(await this.#door.team(), person.email) !== null;
    if (!(await this.#door.belongs(person.email, at))) return false;
    if (isOnTeam) await this.#door.enter(person.email);
    return true;
  }

  /** Whether this vouched-for person comes into a copy open to anybody: nothing is made for them (#386, #394). */
  async #isNewcomer(person: SignedIn): Promise<boolean> {
    return this.#vouched(person) && this.#door.isOpen();
  }

  /**
   * End at the server a session the browser keeps no more; one the server no longer knows has ended already.
   *
   * @remarks
   * The server ends a session by a live access token only. One that has run out is refused while its refresh token
   * still works, so it is renewed first.
   */
  async endLeft(session: Session): Promise<void> {
    const isLive = (await this.#identities.person(session.access)) !== null;
    const live = await (isLive ? session : this.#identities.renew(session.refresh));
    if (live !== null) await this.#identities.end(live.access);
  }

  /** End the session at the server; a request without one has nothing to end. */
  async end(carried: Carried): Promise<void> {
    if (carried.access !== undefined) await this.#identities.end(carried.access);
  }
}
